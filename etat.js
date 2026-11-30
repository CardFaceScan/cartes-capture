/* Analyse de l'état d'une carte brute : repérage des bords, redressement,
   centrage (lignes proposées puis ajustables), coins agrandis, plafond PSA indicatif.
   Tout se fait dans le navigateur. Exposé dans window.Etat. */
(function () {
  const CARD_W = 700, CARD_H = 980;

  function flou(g, w, h) {
    for (let pass = 0; pass < 3; pass++) { // flou boîte 5x5, trois passes
      const t = new Float32Array(w * h);
      for (let y = 0; y < h; y++) { let s = 0; for (let x = -2; x < w + 2; x++) { s += g[y * w + Math.min(w - 1, Math.max(0, x + 2))] - g[y * w + Math.min(w - 1, Math.max(0, x - 3))]; if (x >= 0 && x < w) t[y * w + x] = s / 5; } }
      const u = new Float32Array(w * h);
      for (let x = 0; x < w; x++) { let s = 0; for (let y = -2; y < h + 2; y++) { s += t[Math.min(h - 1, Math.max(0, y + 2)) * w + x] - t[Math.min(h - 1, Math.max(0, y - 3)) * w + x]; if (y >= 0 && y < h) u[y * w + x] = s / 5; } }
      g = u;
    }
    return g;
  }
  /* Luminance et deux axes de couleur, lissés : un bord vert sur fond gris se voit par la couleur même à luminance égale. */
  function grisFlou(img, maxSide) {
    const c = Analyse.canvasFrom(img, maxSide), w = c.width, h = c.height;
    const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    const g = new Float32Array(w * h), c1 = new Float32Array(w * h), c2 = new Float32Array(w * h);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) { const r = d[i], v = d[i + 1], bl = d[i + 2]; g[j] = 0.299 * r + 0.587 * v + 0.114 * bl; c1[j] = 0.8 * (r - v); c2[j] = 0.8 * (bl - (r + v) / 2); }
    return { g: flou(g, w, h), c1: flou(c1, w, h), c2: flou(c2, w, h), w, h, k: c.width / (img.naturalWidth || img.width) };
  }

  function ajuste(pts, sel) {
    let st = 0, sv = 0, stt = 0, stv = 0; for (const [t, v] of sel) { st += t; sv += v; stt += t * t; stv += t * v; }
    const n = sel.length, den = n * stt - st * st, a = den ? (n * stv - st * sv) / den : 0;
    return { a, b: (sv - a * st) / n };
  }
  /* Meilleure droite (v = a*t + b) parmi des points candidats, avec le nombre de lignes de balayage soutenues. */
  function ransac(pts, nT) {
    if (pts.length < 12) return null;
    let best = null, bn = 0;
    for (let it = 0; it < 700; it++) {
      const i = Math.floor(Math.random() * pts.length), j = Math.floor(Math.random() * pts.length);
      if (Math.abs(pts[i][0] - pts[j][0]) < 15) continue;
      const a = (pts[j][1] - pts[i][1]) / (pts[j][0] - pts[i][0]); if (Math.abs(a) > 0.25) continue;
      const b = pts[i][1] - a * pts[i][0];
      const ts = new Set(); for (const p of pts) if (Math.abs(p[1] - (a * p[0] + b)) < 2.5) ts.add(p[0]);
      if (ts.size > bn) { bn = ts.size; best = [a, b]; }
    }
    if (!best) return null;
    const sel = pts.filter(p => Math.abs(p[1] - (best[0] * p[0] + best[1])) < 2.5);
    const ts = [...new Set(sel.map(p => p[0]))].sort((x, y) => x - y);
    // densité : part des lignes de balayage soutenues entre le début et la fin du segment (la carte ne couvre pas toute la photo)
    const etendue = (ts[ts.length - 1] - ts[0]) / 3 + 1, densite = ts.length / etendue;
    const force = sel.reduce((a, p) => a + (p[2] || 0), 0) / sel.length;
    return { ...ajuste(pts, sel), part: bn / nT, n: bn, densite: Math.min(1, densite), force, t0: ts[0], t1: ts[ts.length - 1] };
  }

  /* Pour chaque ligne de balayage, plusieurs contrastes candidats ; on garde les droites longues et régulières,
     puis la plus extérieure (le bord de la carte, pas le cadre imprimé ni la texture du fond). */
  function bord(G, side) {
    const { g, c1, c2, w, h } = G, vertical = side === 'l' || side === 'r', dir = (side === 'l' || side === 't') ? 1 : -1;
    const L = vertical ? w : h, T = vertical ? h : w, lim = Math.floor(L * 0.45), pts = [];
    const grad = (i, j) => Math.max(Math.abs(g[i] - g[j]), Math.abs(c1[i] - c1[j]), Math.abs(c2[i] - c2[j]));
    const prof = new Float32Array(lim); let nT = 0;
    for (let t = Math.floor(T * 0.05); t < T * 0.95; t += 3) {
      nT++;
      let mx = 0;
      for (let s = 0; s < lim; s++) {
        const p = dir > 0 ? s : L - 2 - s;
        prof[s] = vertical ? grad(t * w + p + 1, t * w + p) : grad((p + 1) * w + t, p * w + t);
        if (prof[s] > mx) mx = prof[s];
      }
      const seuil = Math.max(6, mx * 0.25), cand = [];
      for (let s = 1; s < lim - 1; s++) if (prof[s] >= seuil && prof[s] >= prof[s - 1] && prof[s] >= prof[s + 1]) cand.push([prof[s], s]);
      cand.sort((a, b) => b[0] - a[0]);
      for (const [f, s] of cand.slice(0, 10)) pts.push([t, dir > 0 ? s : L - 2 - s, f]);
    }
    const lignes = []; let reste = pts;
    for (let k = 0; k < 6; k++) {
      const r = ransac(reste, nT); if (!r || r.n < Math.max(10, nT * 0.15)) break;
      lignes.push(r); reste = reste.filter(p => Math.abs(p[1] - (r.a * p[0] + r.b)) >= 4);
    }
    if (!lignes.length) return null;
    const pos = l => l.a * (T / 2) + l.b;
    const nMax = Math.max(...lignes.map(l => l.n)), fMax = Math.max(...lignes.map(l => l.force));
    const bonnes = lignes.filter(l => l.n >= nMax * 0.5 && l.densite >= 0.55 && l.force >= fMax * 0.35);
    const tri = l => l.slice().sort((x, y) => dir * (pos(x) - pos(y)));
    const liste = [...tri(bonnes), ...tri(lignes.filter(l => !bonnes.includes(l)))].slice(0, 3).map(l => ({ ...l, part: l.densite }));
    const choix = liste[0];
    return { ...choix, autres: liste };
  }
  const inter = (v, hz) => { const y = (hz.a * v.b + hz.b) / (1 - v.a * hz.a); return [v.a * y + v.b, y]; };

  function detecter(img, opts = {}) {
    const cible = opts.ratio || 0.714, tol = opts.tolerance || 0.025;
    const G = grisFlou(img, opts.taille || 1000);
    const L = { l: bord(G, 'l'), r: bord(G, 'r'), t: bord(G, 't'), b: bord(G, 'b') };
    if (Object.values(L).some(v => !v)) return { ok: false, raison: 'Bords de la carte introuvables.' };
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const quad = (l, r, t, b) => [inter(l, t), inter(r, t), inter(r, b), inter(l, b)].map(([x, y]) => [x / G.k, y / G.k]);
    const dims = q => [(dist(q[0], q[1]) + dist(q[3], q[2])) / 2, (dist(q[0], q[3]) + dist(q[1], q[2])) / 2];
    // si le contour le plus extérieur n'a pas le bon format, essayer les autres droites candidates (cadre imprimé, ombre…)
    let q = quad(L.l, L.r, L.t, L.b), meilleur = null;
    const fmt = qq => { const [a, b] = dims(qq); return Math.min(a, b) / Math.max(a, b); };
    if (Math.abs(fmt(q) - cible) >= tol) {
      const A = k => L[k].autres || [L[k]];
      for (const [il, l] of A('l').entries()) for (const [ir, r] of A('r').entries()) for (const [it, t] of A('t').entries()) for (const [ib, b] of A('b').entries()) {
        const qq = quad(l, r, t, b), [a, c] = dims(qq), f = Math.min(a, c) / Math.max(a, c);
        if (Math.abs(f - cible) >= tol || a < 20 || c < 20) continue;
        const rang = il + ir + it + ib;
        if (!meilleur || rang < meilleur.rang || (rang === meilleur.rang && a * c > meilleur.aire)) meilleur = { rang, q: qq, aire: a * c, sel: { l, r, t, b } };
      }
      if (meilleur) { q = meilleur.q; Object.assign(L, meilleur.sel); }
    }
    const [ww, hh] = dims(q);
    const ratio = Math.min(ww, hh) / Math.max(ww, hh), confiance = Math.min(...Object.values(L).map(v => v.part));
    const W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height, m = Math.min(W0, H0) * 0.008;
    const touche = q.some(([x, y]) => x < m || y < m || x > W0 - m || y > H0 - m);
    const formatOk = Math.abs(ratio - cible) < tol;
    let raison = '';
    if (!formatOk) raison = `Contour incohérent (format ${ratio.toFixed(2)} au lieu de ${cible.toFixed(2).replace('.', ',')}) : un bord se confond avec le fond, ou la carte est coupée par le cadre de la photo.`;
    else if (confiance < 0.55) raison = 'Bords peu nets : un bord se confond avec le fond ou un reflet.';
    else if (touche) raison = 'La carte touche le bord de la photo.';
    return { ok: formatOk && confiance >= 0.55 && !touche, quad: q, ratio, confiance, paysage: ww > hh, raison, formatOk, touche, ww, hh, lignes: L };
  }

  /* Homographie carré unité -> quadrilatère, puis échantillonnage bilinéaire. */
  function homographie(src, dst) {
    const A = [], B = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v);
    }
    for (let c = 0; c < 8; c++) { // Gauss
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; B[r] -= f * B[c]; }
    }
    const h = B.map((b, i) => b / A[i][i]); h.push(1); return h;
  }
  /* opts : largeur, hauteur (taille de la carte en sortie), marge (part de fond conservée autour), source (canvas déjà prêt) */
  function redresser(img, quad, paysage, opts = {}) {
    const cw = opts.largeur || (paysage ? CARD_H : CARD_W), ch = opts.hauteur || (paysage ? CARD_W : CARD_H);
    const mx = Math.round(cw * (opts.marge || 0)), my = Math.round(ch * (opts.marge || 0)), W = cw + 2 * mx, H = ch + 2 * my;
    const srcC = opts.source || Analyse.canvasFrom(img, 2400), k = srcC.width / (img.naturalWidth || img.width);
    const sw = srcC.width, sh = srcC.height, sd = srcC.getContext('2d').getImageData(0, 0, sw, sh).data;
    const hm = homographie([[mx, my], [mx + cw, my], [mx + cw, my + ch], [mx, my + ch]], quad.map(([x, y]) => [x * k, y * k]));
    const out = document.createElement('canvas'); out.width = W; out.height = H;
    const ctx = out.getContext('2d'), od = ctx.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const z = hm[6] * x + hm[7] * y + 1, u = (hm[0] * x + hm[1] * y + hm[2]) / z, v = (hm[3] * x + hm[4] * y + hm[5]) / z;
      const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0, o = (y * W + x) * 4;
      if (x0 < 0 || y0 < 0 || x0 >= sw - 1 || y0 >= sh - 1) { od.data[o + 3] = 255; continue; }
      for (let ch = 0; ch < 3; ch++) {
        const p = (y0 * sw + x0) * 4 + ch;
        od.data[o + ch] = (sd[p] * (1 - fx) + sd[p + 4] * fx) * (1 - fy) + (sd[p + sw * 4] * (1 - fx) + sd[p + sw * 4 + 4] * fx) * fy;
      }
      od.data[o + 3] = 255;
    }
    ctx.putImageData(od, 0, 0);
    return out;
  }

  /* Proposition de cadre intérieur : première ligne de contraste régulier en partant du bord. */
  function proposerInterieur(card) {
    const w = card.width, h = card.height, d = card.getContext('2d').getImageData(0, 0, w, h).data;
    const g = new Float32Array(w * h); for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const res = {};
    for (const side of ['l', 'r', 't', 'b']) {
      const vert = side === 'l' || side === 'r', L = vert ? w : h, T = vert ? h : w;
      const t0 = Math.floor(T * 0.15), t1 = Math.floor(T * 0.85), max = Math.floor(L * 0.2);
      const vals = [];
      const grad = (t, s) => { const p = (side === 'l' || side === 't') ? s : L - 2 - s; return vert ? Math.abs(g[t * w + p + 1] - g[t * w + p]) : Math.abs(g[(p + 1) * w + t] - g[p * w + t]); };
      for (let t = t0; t < t1; t += 4) for (let s = Math.floor(L * 0.01); s < max; s += 2) vals.push(grad(t, s));
      vals.sort((a, b) => a - b); const seuil = Math.max(18, vals[Math.floor(vals.length * 0.9)]);
      let pos = null;
      for (let s = Math.floor(L * 0.012); s < max && pos === null; s++) {
        let n = 0, m = 0; for (let t = t0; t < t1; t += 4) { m++; if (grad(t, s) > seuil) n++; }
        if (n / m > 0.45) pos = s;
      }
      res[side] = pos === null ? Math.round(L * 0.05) : pos;
      res[side + 'Auto'] = pos !== null;
    }
    return res;
  }

  function coins(card) {
    const w = card.width, h = card.height, s = Math.round(Math.min(w, h) * 0.16);
    return [[0, 0], [w - s, 0], [w - s, h - s], [0, h - s]].map(([x, y]) => {
      const c = document.createElement('canvas'); c.width = c.height = 240;
      c.getContext('2d').drawImage(card, x, y, s, s, 0, 0, 240, 240); return c;
    });
  }

  /* Plafond PSA selon le centrage (grille publiée par PSA). r = part du côté le plus large, en %. */
  function plafondRecto(r) {
    if (r <= 55) return { note: 10, txt: '10 possible' };
    if (r <= 60) return { note: 10, txt: '10 limite (55/45 à 60/40)' };
    if (r <= 65) return { note: 9, txt: '9 au mieux' };
    if (r <= 70) return { note: 8, txt: '8 au mieux' };
    if (r <= 75) return { note: 7, txt: '7 au mieux' };
    if (r <= 80) return { note: 6, txt: '6 au mieux' };
    if (r <= 85) return { note: 5, txt: '5 au mieux' };
    if (r <= 90) return { note: 3, txt: '3 au mieux' };
    return { note: 2, txt: '2 ou moins' };
  }
  function plafondVerso(r) {
    if (r <= 75) return { note: 10, txt: '10 possible' };
    if (r <= 90) return { note: 9, txt: '9 au mieux' };
    return { note: 2, txt: '2 ou moins' };
  }
  function ratios(lignes, W, H) {
    const g = lignes.l - lignes.L, d = lignes.R - lignes.r, h = lignes.t - lignes.T, b = lignes.B - lignes.b;
    const part = (a, c) => (a + c) > 0 ? Math.round(100 * Math.max(a, c) / (a + c)) : null;
    return { gd: part(g, d), hb: part(h, b), g, d, h, b, cote_gd: g >= d ? 'gauche' : 'droite', cote_hb: h >= b ? 'haut' : 'bas' };
  }

  window.Etat = { homographie, detecter, redresser, proposerInterieur, coins, plafondRecto, plafondVerso, ratios };
})();
