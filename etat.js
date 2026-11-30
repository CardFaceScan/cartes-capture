/* Analyse de l'état d'une carte brute : repérage des bords, redressement,
   centrage (lignes proposées puis ajustables), coins agrandis, plafond PSA indicatif.
   Tout se fait dans le navigateur. Exposé dans window.Etat. */
(function () {
  const CARD_W = 700, CARD_H = 980;

  function grisFlou(img, maxSide) {
    const c = Analyse.canvasFrom(img, maxSide), w = c.width, h = c.height;
    const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    let g = new Float32Array(w * h);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    for (let pass = 0; pass < 2; pass++) { // flou boîte 5x5, deux passes
      const t = new Float32Array(w * h);
      for (let y = 0; y < h; y++) { let s = 0; for (let x = -2; x < w + 2; x++) { s += g[y * w + Math.min(w - 1, Math.max(0, x + 2))] - g[y * w + Math.min(w - 1, Math.max(0, x - 3))]; if (x >= 0 && x < w) t[y * w + x] = s / 5; } }
      const u = new Float32Array(w * h);
      for (let x = 0; x < w; x++) { let s = 0; for (let y = -2; y < h + 2; y++) { s += t[Math.min(h - 1, Math.max(0, y + 2)) * w + x] - t[Math.min(h - 1, Math.max(0, y - 3)) * w + x]; if (y >= 0 && y < h) u[y * w + x] = s / 5; } }
      g = u;
    }
    return { g, w, h, k: c.width / (img.naturalWidth || img.width) };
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
    for (let it = 0; it < 600; it++) {
      const i = Math.floor(Math.random() * pts.length), j = Math.floor(Math.random() * pts.length);
      if (Math.abs(pts[i][0] - pts[j][0]) < 20) continue;
      const a = (pts[j][1] - pts[i][1]) / (pts[j][0] - pts[i][0]); if (Math.abs(a) > 0.25) continue;
      const b = pts[i][1] - a * pts[i][0];
      const ts = new Set(); for (const p of pts) if (Math.abs(p[1] - (a * p[0] + b)) < 2.5) ts.add(p[0]);
      if (ts.size > bn) { bn = ts.size; best = [a, b]; }
    }
    if (!best) return null;
    const sel = pts.filter(p => Math.abs(p[1] - (best[0] * p[0] + best[1])) < 2.5);
    return { ...ajuste(pts, sel), part: bn / nT };
  }

  /* Pour chaque ligne de balayage, plusieurs contrastes candidats ; on garde les droites bien soutenues,
     puis la plus extérieure (le bord de la carte, pas le cadre imprimé ni la texture du fond). */
  function bord(G, side) {
    const { g, w, h } = G, vertical = side === 'l' || side === 'r', dir = (side === 'l' || side === 't') ? 1 : -1;
    const L = vertical ? w : h, T = vertical ? h : w, lim = Math.floor(L * 0.4), pts = [];
    const prof = new Float32Array(lim); let nT = 0;
    for (let t = Math.floor(T * 0.12); t < T * 0.88; t += 3) {
      nT++;
      for (let s = 0; s < lim; s++) {
        const p = dir > 0 ? s : L - 2 - s;
        prof[s] = vertical ? Math.abs(g[t * w + p + 1] - g[t * w + p]) : Math.abs(g[(p + 1) * w + t] - g[p * w + t]);
      }
      const cand = [];
      for (let s = 1; s < lim - 1; s++) if (prof[s] >= 10 && prof[s] >= prof[s - 1] && prof[s] >= prof[s + 1]) cand.push([prof[s], s]);
      cand.sort((a, b) => b[0] - a[0]);
      for (const [, s] of cand.slice(0, 8)) pts.push([t, dir > 0 ? s : L - 2 - s]);
    }
    const lignes = []; let reste = pts;
    for (let k = 0; k < 4; k++) {
      const r = ransac(reste, nT); if (!r || r.part < 0.35) break;
      lignes.push(r); reste = reste.filter(p => Math.abs(p[1] - (r.a * p[0] + r.b)) >= 4);
    }
    if (!lignes.length) return null;
    const pos = l => l.a * (T / 2) + l.b;
    const fortes = lignes.filter(l => l.part >= 0.55);
    const choix = (fortes.length ? fortes : lignes).sort((x, y) => dir * (pos(x) - pos(y)))[0];
    return choix;
  }
  const inter = (v, hz) => { const y = (hz.a * v.b + hz.b) / (1 - v.a * hz.a); return [v.a * y + v.b, y]; };

  function detecter(img, opts = {}) {
    const cible = opts.ratio || 0.714, tol = opts.tolerance || 0.025;
    const G = grisFlou(img, opts.taille || 1000);
    const L = { l: bord(G, 'l'), r: bord(G, 'r'), t: bord(G, 't'), b: bord(G, 'b') };
    if (Object.values(L).some(v => !v)) return { ok: false, raison: 'Bords de la carte introuvables.' };
    const q = [inter(L.l, L.t), inter(L.r, L.t), inter(L.r, L.b), inter(L.l, L.b)].map(([x, y]) => [x / G.k, y / G.k]);
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const ww = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2, hh = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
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
