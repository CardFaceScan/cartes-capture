/* Analyse de l'état d'une carte brute : repérage des bords, redressement,
   centrage (lignes proposées puis ajustables), coins agrandis, plafond PSA indicatif.
   Tout se fait dans le navigateur. Exposé dans window.Etat. */
(function () {
  const CARD_W = 700, CARD_H = 980;

  function flou(g, w, h) {
    const cl = (v, n) => v < 0 ? 0 : v >= n ? n - 1 : v;
    for (let pass = 0; pass < 3; pass++) { // flou boîte 5x5, trois passes (fenêtre initialisée, bords répétés)
      const t = new Float32Array(w * h);
      for (let y = 0; y < h; y++) { const o = y * w; let s = 0; for (let k = -2; k <= 2; k++) s += g[o + cl(k, w)]; t[o] = s / 5; for (let x = 1; x < w; x++) { s += g[o + cl(x + 2, w)] - g[o + cl(x - 3, w)]; t[o + x] = s / 5; } }
      const u = new Float32Array(w * h);
      for (let x = 0; x < w; x++) { let s = 0; for (let k = -2; k <= 2; k++) s += t[cl(k, h) * w + x]; u[x] = s / 5; for (let y = 1; y < h; y++) { s += t[cl(y + 2, h) * w + x] - t[cl(y - 3, h) * w + x]; u[y * w + x] = s / 5; } }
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
    let best = null, bn = 0, graine = ((typeof window !== 'undefined' && window.__graineRansac) || 12345) + pts.length; // fixed seed: the same photo always gives the same lines
    const hasard = () => { graine = (graine * 1103515245 + 12345) >>> 0; return (graine >>> 8) / 16777216; };
    for (let it = 0; it < 1500; it++) {
      const i = Math.floor(hasard() * pts.length), j = Math.floor(hasard() * pts.length);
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
      const seuil = Math.max(3, mx * 0.15), cand = [];
      for (let s = 1; s < lim - 1; s++) if (prof[s] >= seuil && prof[s] >= prof[s - 1] && prof[s] >= prof[s + 1]) cand.push([prof[s], s]);
      cand.sort((a, b) => b[0] - a[0]);
      const garde = new Set(cand.slice(0, 10));
      for (const c of cand.slice().sort((a, b) => a[1] - b[1]).slice(0, 6)) garde.add(c); // les plus extérieurs, même moins contrastés
      for (const [f, s] of garde) pts.push([t, dir > 0 ? s : L - 2 - s, f]);
    }
    const lignes = []; let reste = pts;
    for (let k = 0; k < 10; k++) {
      const r = ransac(reste, nT); if (!r || r.n < Math.max(10, nT * 0.15)) break;
      lignes.push(r); reste = reste.filter(p => Math.abs(p[1] - (r.a * p[0] + r.b)) >= 4);
    }
    if (!lignes.length) return null;
    const pos = l => l.a * (T / 2) + l.b;
    const nMax = Math.max(...lignes.map(l => l.n)), fMax = Math.max(...lignes.map(l => l.force));
    const bonnes = lignes.filter(l => l.n >= nMax * 0.5 && l.densite >= 0.55 && l.force >= fMax * 0.35);
    const tri = l => l.slice().sort((x, y) => dir * (pos(x) - pos(y)));
    // note de chaque droite : régularité × « fond à l'extérieur, carte à l'intérieur » (une bande de couleur en bordure
    // de carte donne sinon une ligne intérieure plus contrastée que le vrai bord)
    for (const l of lignes) {
      if (G.fond !== undefined) { const c = cotes(G, l, vertical, dir); l.dehors = c.dehors; l.dedans = c.dedans; l.fondOk = c.dehors * Math.min(1, c.dedans / 0.5); }
      else l.fondOk = 0.5;
      l.note = Math.min(1, l.densite) * l.fondOk;
    }
    const liste = [...tri(bonnes), ...tri(lignes.filter(l => !bonnes.includes(l)))].map(l => ({ ...l, part: l.densite }));
    const parNote = lignes.filter(l => l.densite >= 0.45).sort((x, y) => y.note - x.note);
    return { ...liste[0], toutes: lignes, autres: liste.slice(0, 3), candidats: tri(parNote.slice(0, 5)).map(l => ({ ...l, part: l.densite })) };
  }
  /* Modèle de fond : couleur médiane de la bande extérieure de l'image (ou de bandes choisies). */
  function modeleFond(G, zones) {
    const { g, c1, c2, w, h } = G, e = [], pas = 3;
    for (const [x0, x1, y0, y1] of zones) for (let y = Math.max(0, Math.round(y0)); y < Math.min(h, Math.round(y1)); y += pas) for (let x = Math.max(0, Math.round(x0)); x < Math.min(w, Math.round(x1)); x += pas) { const i = y * w + x; e.push([g[i], c1[i], c2[i]]); }
    if (e.length < 20) return null;
    const med = k => { const a = e.map(v => v[k]).sort((x, y) => x - y); return a[a.length >> 1]; };
    const m = [med(0), med(1), med(2)];
    const d = e.map(v => 0.5 * Math.abs(v[0] - m[0]) + Math.abs(v[1] - m[1]) + Math.abs(v[2] - m[2])).sort((x, y) => x - y);
    return { m, seuil: Math.max(12, 2 * d[Math.floor(d.length * 0.8)]) };
  }
  const estFond = (G, i) => { const f = G.fond, m = f.m; return 0.5 * Math.abs(G.g[i] - m[0]) + Math.abs(G.c1[i] - m[1]) + Math.abs(G.c2[i] - m[2]) < f.seuil; };
  /* Côtés d'une droite, comparés localement : juste à l'extérieur, ça doit ressembler au fond plus loin dehors
     (sinon c'est une bande imprimée de la carte) ; juste à l'intérieur, ça doit en différer. */
  function cotes(G, l, vertical, dir) {
    const { g, c1, c2, w, h } = G, lim = vertical ? w : h, [k1, k2] = G.fars || [0.05, 0.08], f1 = Math.round(Math.min(w, h) * k1), f2 = Math.round(Math.min(w, h) * k2);
    const at = (t, v) => vertical ? t * w + v : v * w + t;
    const d = (i, j) => 0.35 * Math.abs(g[i] - g[j]) + Math.abs(c1[i] - c1[j]) + Math.abs(c2[i] - c2[j]); // l'ombre de la carte assombrit sans changer la couleur
    let n = 0, dh = 0, dd = 0;
    for (let t = l.t0; t <= l.t1; t += 3) {
      const v = l.a * t + l.b, tt = Math.round(t);
      const vo = Math.round(v - dir * 8), vi = Math.round(v + dir * 8);
      const fars = [Math.round(v - dir * f1), Math.round(v - dir * f2)].filter(x => x >= 0 && x < lim);
      if (vo < 0 || vo >= lim || vi < 0 || vi >= lim) continue;
      n++;
      if (!fars.length) continue; // droite collée au bord de l'image : pas une carte entière
      const io = at(tt, vo), ii = at(tt, vi), vo2 = Math.round(v - dir * 14), io2 = vo2 >= 0 && vo2 < lim ? at(tt, vo2) : io;
      // juste dehors : la tranche ou l'ombre de la carte peuvent occuper quelques pixels, on regarde aussi un peu plus loin
      // a very saturated border (yellow on black cloth) leaves a blur halo a few pixels outside: the tolerance follows the edge contrast
      const tol = G.halo ? Math.max(12, 0.2 * Math.min(...fars.map(x => d(ii, at(tt, x))))) : 12; // close-up corners only
      if (fars.every(x => d(io, at(tt, x)) < tol) || fars.every(x => d(io2, at(tt, x)) < tol)) dh++;
      if (fars.every(x => d(ii, at(tt, x)) >= 12)) dd++;
    }
    return n ? { dehors: dh / n, dedans: dd / n } : { dehors: 0, dedans: 0 };
  }
  /* Format réel d'un quadrilatère vu en perspective (méthode du tableau blanc, focale supposée ≈ 0,75 × grand côté de l'image). */
  function formatReel(q, W0, H0) {
    const f = 0.75 * Math.max(W0, H0), u0 = W0 / 2, v0 = H0 / 2;
    const P = p => [p[0] - u0, p[1] - v0, 1];
    const X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], D = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const m1 = P(q[0]), m2 = P(q[1]), m3 = P(q[3]), m4 = P(q[2]);
    const k2 = D(X(m1, m4), m3) / D(X(m2, m4), m3), k3 = D(X(m1, m4), m2) / D(X(m3, m4), m2);
    const n2 = m2.map((v, i) => k2 * v - m1[i]), n3 = m3.map((v, i) => k3 * v - m1[i]);
    const N = n => (n[0] * n[0] + n[1] * n[1]) / (f * f) + n[2] * n[2];
    const r = Math.sqrt(N(n2) / N(n3));
    return isFinite(r) && r > 0 ? Math.min(r, 1 / r) : null;
  }
  const inter = (v, hz) => { const y = (hz.a * v.b + hz.b) / (1 - v.a * hz.a); return [v.a * y + v.b, y]; };

  function detecter(img, opts = {}) {
    const cible = opts.ratio || 0.714, tol = opts.tolerance || 0.025;
    const G = grisFlou(img, opts.taille || 1000); G.fond = true;
    const L = { l: bord(G, 'l'), r: bord(G, 'r'), t: bord(G, 't'), b: bord(G, 'b') };
    if (Object.values(L).some(v => !v)) return { ok: false, raison: 'Bords de la carte introuvables.' };
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const quad = (l, r, t, b) => [inter(l, t), inter(r, t), inter(r, b), inter(l, b)].map(([x, y]) => [x / G.k, y / G.k]);
    const dims = q => [(dist(q[0], q[1]) + dist(q[3], q[2])) / 2, (dist(q[0], q[3]) + dist(q[1], q[2])) / 2];
    // si le contour le plus extérieur n'a pas le bon format, essayer les autres droites candidates (cadre imprimé, ombre…)
    let q = quad(L.l, L.r, L.t, L.b), meilleur = null;
    const W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height;
    const fmt = qq => formatReel(qq, W0, H0) ?? (([a, b]) => Math.min(a, b) / Math.max(a, b))(dims(qq));
    // combinaisons des meilleures droites de chaque côté : bon format, puis meilleure note « fond dehors / carte dedans »
    G.cands = Object.fromEntries(Object.entries(L).map(([k, v]) => [k, v.candidats]));
    {
      const C = k => L[k].candidats.length ? L[k].candidats : [L[k]];
      for (const l of C('l')) for (const r of C('r')) for (const t of C('t')) for (const b of C('b')) {
        const qq = quad(l, r, t, b), [a, c] = dims(qq);
        if (a < 20 || c < 20 || Math.abs(fmt(qq) - cible) >= tol) continue;
        let note = l.note + r.note + t.note + b.note + 1e-6 * a * c - 10 * Math.abs(fmt(qq) - cible);
        if (opts.attendu) { // la carte est guidée vers le cadre : taille et position attendues
          const A = opts.attendu, taille = Math.max(a, c) / A.h, cx = qq.reduce((s, p) => s + p[0], 0) / 4, cy = qq.reduce((s, p) => s + p[1], 0) / 4;
          if (taille < 0.5 || taille > 1.5) continue;
          note -= 2 * Math.abs(Math.log(taille)) + 2 * Math.hypot(cx - A.cx, cy - A.cy) / A.h;
        }
        if (!meilleur || note > meilleur.note) meilleur = { note, q: qq, sel: { l, r, t, b } };
      }
      G.combi = meilleur ? +meilleur.note.toFixed(2) : null;
      if (meilleur && meilleur.note > (opts.attendu ? 1.2 : 1.6)) { q = meilleur.q; Object.assign(L, meilleur.sel); }
      meilleur = null;
    }
    if (Math.abs(fmt(q) - cible) >= tol) {
      const A = k => L[k].autres || [L[k]];
      for (const [il, l] of A('l').entries()) for (const [ir, r] of A('r').entries()) for (const [it, t] of A('t').entries()) for (const [ib, b] of A('b').entries()) {
        const qq = quad(l, r, t, b), [a, c] = dims(qq), f = fmt(qq);
        if (Math.abs(f - cible) >= tol || a < 20 || c < 20) continue;
        const rang = il + ir + it + ib;
        if (!meilleur || rang < meilleur.rang || (rang === meilleur.rang && a * c > meilleur.aire)) meilleur = { rang, q: qq, aire: a * c, sel: { l, r, t, b } };
      }
      if (meilleur) { q = meilleur.q; Object.assign(L, meilleur.sel); }
    }
    const [ww, hh] = dims(q);
    const ratio = fmt(q), confiance = Math.min(...Object.values(L).map(v => v.part)), m = Math.min(W0, H0) * 0.008;
    const touche = q.some(([x, y]) => x < m || y < m || x > W0 - m || y > H0 - m);
    const formatOk = Math.abs(ratio - cible) < tol;
    let raison = '';
    if (!formatOk) raison = `Contour incohérent (format ${ratio.toFixed(2)} au lieu de ${cible.toFixed(2).replace('.', ',')}) : un bord se confond avec le fond, ou la carte est coupée par le cadre de la photo.`;
    else if (confiance < 0.55) raison = 'Bords peu nets : un bord se confond avec le fond ou un reflet.';
    else if (touche) raison = 'La carte touche le bord de la photo.';
    return { ok: formatOk && confiance >= 0.55 && !touche, quad: q, ratio, confiance, paysage: ww > hh, raison, formatOk, touche, ww, hh, lignes: L, combi: G.combi, cands: G.cands };
  }

  /* Gros plan sur un coin : les deux bords qui se rejoignent près du point visé (opts.cible, coordonnées de l'image).
     quel : 0 haut-gauche, 1 haut-droite, 2 bas-droite, 3 bas-gauche (tel que vu à l'écran). */
  function coin(img, quel, opts = {}) {
    const G = grisFlou(img, opts.taille || 720); G.fond = true; G.fars = [0.09, 0.15]; G.halo = true; // de près, la bordure imprimée est large
    const [sv, sh] = [['l', 't'], ['r', 't'], ['r', 'b'], ['l', 'b']][quel];
    const V = bord(G, sv), H = bord(G, sh);
    if (!V || !H) return { ok: false };
    const m = Math.min(G.w, G.h), cx = (opts.cible ? opts.cible[0] : G.w / 2) * G.k, cy = (opts.cible ? opts.cible[1] : G.h / 2) * G.k;
    const paires = [];
    for (const v of (V.candidats.length ? V.candidats : [V])) for (const h of (H.candidats.length ? H.candidats : [H])) {
      const p = inter(v, h); if (!isFinite(p[0]) || !isFinite(p[1])) continue;
      const d = Math.hypot(p[0] - cx, p[1] - cy) / m;
      if (d > 0.22) continue;
      // les bords doivent partir du sommet vers l'intérieur de la carte
      const versBas = sh === 't', versDroite = sv === 'l';
      const okV = versBas ? v.t1 > p[1] + m * 0.15 : v.t0 < p[1] - m * 0.15, okH = versDroite ? h.t1 > p[0] + m * 0.15 : h.t0 < p[0] - m * 0.15;
      if (!okV || !okH) continue;
      const note = (v.note ?? 0.5) + (h.note ?? 0.5) - 2 * d;
      paires.push({ note, p, v, h, d });
    }
    if (!paires.length) return { ok: false };
    // parmi les bonnes paires, le sommet le plus à l'extérieur : le coin de la carte, pas celui du cadre imprimé
    const top = Math.max(...paires.map(q => q.note)), sxc = sv === 'l' ? 1 : -1, syc = sh === 't' ? 1 : -1;
    const best = paires.filter(q => q.note >= top - 0.35).sort((a, b) => (sxc * a.p[0] + syc * a.p[1]) - (sxc * b.p[0] + syc * b.p[1]))[0];
    const k = G.k;
    return { ok: best.note > 0.6 && best.d < 0.12, note: best.note, ecart: best.d, pt: [best.p[0] / k, best.p[1] / k],
      v: { a: best.v.a, b: best.v.b / k }, h: { a: best.h.a, b: best.h.b / k }, confiance: Math.min(best.v.densite, best.h.densite) };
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

  /* Edge refinement: the outline found on a reduced picture can be a few millimetres off (a dark card border on a dark mat,
     a printed line taken for the edge). The card is straightened with a wide margin, each side is looked for again across
     that margin at many points (strongest light/colour step), a straight line is fitted through them (median slopes),
     and the corrected corners are mapped back onto the photo. A side is only moved when most points agree. */
  function affiner(img, quad, paysage, opts = {}) {
    const cw = paysage ? 560 : 400, ch = paysage ? 400 : 560, mg = 0.07, mx = Math.round(cw * mg), my = Math.round(ch * mg), W = cw + 2 * mx, H = ch + 2 * my;
    const srcC = opts.source || Analyse.canvasFrom(img, 2400);
    const R = redresser(img, quad, paysage, { largeur: cw, hauteur: ch, marge: mg, source: srcC });
    const d = R.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const L = new Float32Array(W * H), U = new Float32Array(W * H), V = new Float32Array(W * H);
    for (let i = 0, j = 0; j < L.length; i += 4, j++) { const r = d[i], g = d[i + 1], b = d[i + 2]; L[j] = 0.299 * r + 0.587 * g + 0.114 * b; U[j] = r - g; V[j] = b - (r + g) / 2; }
    const at = (A, x, y) => A[Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))];
    // side k: 0 top, 1 right, 2 bottom, 3 left. Profile from the photo border inward, across [0, 2*margin].
    const cotes = [];
    for (let k = 0; k < 4; k++) {
      const horiz = k % 2 === 0, Ls = horiz ? cw : ch, m = horiz ? my : mx, N = 28, pts = [];
      for (let n = 0; n < N; n++) {
        const s = (horiz ? mx : my) + Ls * (0.12 + 0.76 * n / (N - 1));
        let best = -1, bp = null; const prof = [];
        for (let t = 0; t < 2 * m; t++) {
          // average over a short segment along the side (3 px) to calm the mat texture
          let l = 0, u = 0, v = 0;
          for (let e = -2; e <= 2; e++) {
            const x = horiz ? Math.round(s + e) : (k === 1 ? W - 1 - t : t), y = horiz ? (k === 2 ? H - 1 - t : t) : Math.round(s + e);
            l += at(L, x, y); u += at(U, x, y); v += at(V, x, y);
          }
          prof.push([l / 5, u / 5, v / 5]);
        }
        // the card edge is the FIRST strong step met coming from the mat (printed lines further in can be stronger)
        const G = []; for (let t = 2; t < prof.length - 2; t++) { const a = prof[t - 2], b = prof[t + 2]; G[t] = Math.abs(b[0] - a[0]) + 0.6 * Math.abs(b[1] - a[1]) + 0.6 * Math.abs(b[2] - a[2]); }
        const gmax = Math.max(...G.filter(v => v != null));
        for (let t = 3; t < prof.length - 3; t++) if (G[t] >= 0.5 * gmax && G[t] >= G[t - 1] && G[t] >= G[t + 1]) { best = G[t]; bp = t; break; }
        if (bp != null && best > 12) pts.push([s, bp]);
      }
      if (pts.length < N * 0.5) { cotes.push(null); continue; }
      // robust line t = a*s + b: median of pairwise slopes, then median intercept; keep if most points are close
      const pentes = []; for (let i = 0; i < pts.length; i++) for (let j = i + 3; j < pts.length; j += 3) pentes.push((pts[j][1] - pts[i][1]) / (pts[j][0] - pts[i][0]));
      pentes.sort((p, q) => p - q); const a = pentes[pentes.length >> 1] || 0;
      const bs = pts.map(([s, t]) => t - a * s).sort((p, q) => p - q), b = bs[bs.length >> 1];
      const proches = pts.filter(([s, t]) => Math.abs(t - (a * s + b)) <= 2.5).length / pts.length;
      const decal = Math.abs(a * ((horiz ? mx : my) + Ls / 2) + b - m);
      cotes.push(proches >= 0.6 && Math.abs(a) < 0.08 && decal < m * 0.9 ? { a, b, proches } : null);
    }
    // lines in straightened coordinates, missing sides keep the expected place
    const ligne = k => { const c = cotes[k], horiz = k % 2 === 0; const a = c ? c.a : 0, b = c ? c.b : (horiz ? my : mx);
      // convert "t from the border" to absolute coordinate as a function of s
      if (k === 0) return { h: true, f: x => a * x + b }; if (k === 2) return { h: true, f: x => H - 1 - (a * x + b) };
      if (k === 3) return { h: false, f: y => a * y + b }; return { h: false, f: y => W - 1 - (a * y + b) }; };
    const inter = (lh, lv) => { let x = lv.f(H / 2), y = lh.f(x); for (let i = 0; i < 6; i++) { x = lv.f(y); y = lh.f(x); } return [x, y]; };
    const T = ligne(0), Rr = ligne(1), Bo = ligne(2), Le = ligne(3);
    const coinsR = [inter(T, Le), inter(T, Rr), inter(Bo, Rr), inter(Bo, Le)];
    const k = srcC.width / (img.naturalWidth || img.width);
    const hm = homographie([[mx, my], [mx + cw, my], [mx + cw, my + ch], [mx, my + ch]], quad.map(([x, y]) => [x * k, y * k]));
    const versPhoto = ([x, y]) => { const z = hm[6] * x + hm[7] * y + 1; return [(hm[0] * x + hm[1] * y + hm[2]) / z / k, (hm[3] * x + hm[4] * y + hm[5]) / z / k]; };
    return { quad: coinsR.map(versPhoto), cotes: cotes.map(c => c ? +c.proches.toFixed(2) : null) };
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

  window.Etat = { homographie, detecter, affiner, coin, formatReel, _bord: bord, _gris: grisFlou, redresser, proposerInterieur, coins, plafondRecto, plafondVerso, ratios };
})();
