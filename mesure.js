/* Measures in millimetres and quality checks, from the raw photos (before assembly).
   - feuille(): printed reference sheet → true card size (trimmed cards), colour balance, uneven light
   - etui(): sleeve or toploader around the card
   - bombement(): bowed / warped card, from the edges seen in the low-angle views
   - fusionner(): several consecutive frames of the same close-up averaged (less noise)
   - lignesImpression(): thin lines crossing both opposite plain borders (factory print lines)
   - annoter(): defects circled on the card image */
(function () {
  /* ---------- small linear algebra ---------- */
  function resoudre(M, b) { // Gauss with partial pivoting, M n×n
    const n = b.length, A = M.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return null; [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
    }
    return A.map((r, i) => r[n] / r[i]);
  }
  /* homography src → dst from 4 or more point pairs (normalised DLT, least squares) */
  function homographie(src, dst) {
    const norm = P => { const mx = P.reduce((s, p) => s + p[0], 0) / P.length, my = P.reduce((s, p) => s + p[1], 0) / P.length;
      const d = P.reduce((s, p) => s + Math.hypot(p[0] - mx, p[1] - my), 0) / P.length || 1, k = Math.SQRT2 / d; return { f: p => [(p[0] - mx) * k, (p[1] - my) * k], mx, my, k }; };
    const ns = norm(src), nd = norm(dst), S = src.map(ns.f), D = dst.map(nd.f);
    const N = Array.from({ length: 8 }, () => new Array(8).fill(0)), v = new Array(8).fill(0);
    for (let i = 0; i < S.length; i++) {
      const [x, y] = S[i], [u, w] = D[i];
      for (const [row, rhs] of [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -w * x, -w * y], w]])
        for (let a = 0; a < 8; a++) { v[a] += row[a] * rhs; for (let b = 0; b < 8; b++) N[a][b] += row[a] * row[b]; }
    }
    const h = resoudre(N, v); if (!h) return null;
    // undo the normalisations: H = Td⁻¹ · Hn · Ts
    const Hn = [[h[0], h[1], h[2]], [h[3], h[4], h[5]], [h[6], h[7], 1]];
    const Ts = [[ns.k, 0, -ns.k * ns.mx], [0, ns.k, -ns.k * ns.my], [0, 0, 1]], Tdi = [[1 / nd.k, 0, nd.mx], [0, 1 / nd.k, nd.my], [0, 0, 1]];
    const mul = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
    const H = mul(mul(Tdi, Hn), Ts), s = H[2][2];
    return H.map(r => r.map(x => x / s));
  }
  const ap = (H, p) => { const w = H[2][0] * p[0] + H[2][1] * p[1] + H[2][2]; return [(H[0][0] * p[0] + H[0][1] * p[1] + H[0][2]) / w, (H[1][0] * p[0] + H[1][1] * p[1] + H[1][2]) / w]; };
  const inverse = H => { const [a, b, c] = H[0], [d, e, f] = H[1], [g, h, i] = H[2], A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
    return [[A, -(b * i - c * h), b * f - c * e], [B, a * i - c * g, -(a * f - c * d)], [C, -(a * h - b * g), a * e - b * d]].map(r => r.map(x => x / det)); };

  /* grey + colour reader on a region of a canvas, bilinear */
  function lecteur(canvas, x0, y0, x1, y1) {
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(canvas.width, Math.ceil(x1)); y1 = Math.min(canvas.height, Math.ceil(y1));
    const w = x1 - x0, h = y1 - y0; if (w < 4 || h < 4) return null;
    const d = canvas.getContext('2d').getImageData(x0, y0, w, h).data, G = new Float32Array(w * h);
    for (let i = 0, j = 0; j < G.length; i += 4, j++) G[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const gris = (x, y) => { x -= x0; y -= y0; if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return null; const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, p = yi * w + xi;
      return (G[p] * (1 - fx) + G[p + 1] * fx) * (1 - fy) + (G[p + w] * (1 - fx) + G[p + w + 1] * fx) * fy; };
    const rgb = (x, y) => { x = Math.round(x - x0); y = Math.round(y - y0); if (x < 0 || y < 0 || x >= w || y >= h) return null; const p = (y * w + x) * 4; return [d[p], d[p + 1], d[p + 2]]; };
    return { gris, rgb };
  }
  const L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const median = a => { const b = a.filter(v => v != null && isFinite(v)).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };

  /* Edge position across one side: samples along the side, strongest step along the normal (sub-pixel).
     side k of quad (0 top, 1 right, 2 bottom, 3 left), quad in clockwise order from top left.
     Returns points [t (0..1 along the side), x, y] in image pixels. */
  function pointsCote(R, quad, k, { n = 30, t0 = 0.12, t1 = 0.88, demi = 12, pas = 0.5 } = {}) {
    const a = quad[k], b = quad[(k + 1) % 4], l = L(a, b), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], no = [u[1], -u[0]]; // outward normal
    const m = Math.ceil(demi / pas), prof = [];
    for (let i = 0; i < n; i++) {
      const t = t0 + (t1 - t0) * i / (n - 1), c = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const g = []; for (let j = -m - 2; j <= m + 2; j++) g.push(R.gris(c[0] + no[0] * j * pas, c[1] + no[1] * j * pas));
      if (g.some(v => v == null)) continue;
      const s = g.map((_, j) => j && j < g.length - 1 ? (g[j - 1] + 2 * g[j] + g[j + 1]) / 4 : g[j]);
      prof.push({ t, c, d: s.map((_, j) => j && j < s.length - 1 ? Math.abs(s[j + 1] - s[j - 1]) : 0) });
    }
    if (!prof.length) return [];
    // the card edge is where most samples show a step at the same depth (print details inside the card vary from one sample to the next)
    const moy = prof[0].d.map((_, j) => median(prof.map(p => p.d[j])));
    let pk = 2; for (let j = 2; j < moy.length - 2; j++) if (moy[j] > moy[pk]) pk = j;
    const fen = Math.max(3, Math.round(1.5 / pas) + 2), out = [];
    for (const { t, c, d } of prof) {
      let best = -1, bv = 0;
      for (let j = Math.max(2, pk - fen); j <= Math.min(d.length - 3, pk + fen); j++) if (d[j] > bv) { bv = d[j]; best = j; }
      if (best < 0 || bv < 6) continue;
      const y0 = d[best - 1], y2 = d[best + 1], den = y0 - 2 * bv + y2, off = den ? 0.5 * (y0 - y2) / den : 0;
      const q = (best + off - m - 2) * pas;
      out.push([t, c[0] + no[0] * q, c[1] + no[1] * q, bv]);
    }
    return out;
  }
  /* straight line through points, robust: fit, drop the worst, refit. Line as point + unit direction. */
  function droite(P) {
    let pts = P.slice();
    for (let it = 0; it < 3 && pts.length >= 5; it++) {
      const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length, my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      let sxx = 0, syy = 0, sxy = 0; for (const p of pts) { sxx += (p[0] - mx) ** 2; syy += (p[1] - my) ** 2; sxy += (p[0] - mx) * (p[1] - my); }
      const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), d = [Math.cos(th), Math.sin(th)], nn = [-d[1], d[0]];
      const r = pts.map(p => Math.abs((p[0] - mx) * nn[0] + (p[1] - my) * nn[1])), lim = Math.max(median(r) * 3, 1e-6);
      const garde = pts.filter((p, i) => r[i] <= lim);
      if (garde.length === pts.length || it === 2) return { p: [mx, my], d, n: pts.length, res: median(r) };
      pts = garde;
    }
    if (pts.length < 2) return null;
    const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length, my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const d0 = [pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]], l0 = Math.hypot(...d0) || 1;
    return { p: [mx, my], d: [d0[0] / l0, d0[1] / l0], n: pts.length, res: 0 };
  }
  const inter = (A, B) => { const det = A.d[0] * B.d[1] - A.d[1] * B.d[0]; if (Math.abs(det) < 1e-9) return null; const t = ((B.p[0] - A.p[0]) * B.d[1] - (B.p[1] - A.p[1]) * B.d[0]) / det; return [A.p[0] + A.d[0] * t, A.p[1] + A.d[1] * t]; };

  /* ---------- printed reference sheet ---------- */
  // sheet layout in mm, card window centre at (0, 0), portrait: markers at (±28, ±57), grey patches 8×5 mm on the rows y = ±57
  const MARQ = [[-28, -57], [28, -57], [28, 57], [-28, 57]], PATCH_X = [-14.25, -4.75, 4.75, 14.25], PATCH_G = [1.0, 0.7, 0.45, 0.25];
  const FORMATS = [
    { nom: 'standard sports card (2.5 × 3.5 in)', w: 63.5, h: 88.9 },
    { nom: 'Pokémon / Magic standard', w: 63, h: 88 },
    { nom: 'Yu-Gi-Oh! / Japanese small size', w: 59, h: 86 },
    { nom: '1952–56 Topps size', w: 66.7, h: 95.3 },
    { nom: '1933 Goudey size', w: 60.3, h: 73 }
  ];
  /* canvas: full-resolution overview photo; quad: the card in it (clockwise from top left). */
  function feuille(canvas, quad) {
    const t0 = performance.now();
    const paysage = (L(quad[0], quad[1]) + L(quad[3], quad[2])) > (L(quad[0], quad[3]) + L(quad[1], quad[2]));
    const sw = paysage ? 88.4 : 63.2, sh = paysage ? 63.2 : 88.4; // nominal card, only to predict where the sheet is
    const rot = p => paysage ? [p[1], p[0]] : p; // sheet coordinates → image-aligned frame
    const H0 = homographie([[-sw / 2, -sh / 2], [sw / 2, -sh / 2], [sw / 2, sh / 2], [-sw / 2, sh / 2]], quad); if (!H0) return { ok: false, raison: 'geometry' };
    const X = paysage ? 70 : 49, Y = paysage ? 49 : 70, ppm = 6, W = Math.round(2 * X * ppm), Hh = Math.round(2 * Y * ppm);
    const coins = [[-X, -Y], [X, -Y], [X, Y], [-X, Y]].map(p => ap(H0, p)), xs = coins.map(p => p[0]), ys = coins.map(p => p[1]);
    const R = lecteur(canvas, Math.min(...xs) - 4, Math.min(...ys) - 4, Math.max(...xs) + 4, Math.max(...ys) + 4); if (!R) return { ok: false, raison: 'outside' };
    // rectified view of the sheet around the card (6 px per mm)
    const img = new Float32Array(W * Hh); let vus = 0;
    for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) { const p = ap(H0, [i / ppm - X, j / ppm - Y]), v = R.gris(p[0], p[1]); img[j * W + i] = v == null ? -1 : v; if (v != null) vus++; }
    if (vus < W * Hh * 0.6) return { ok: false, raison: 'sheet not in view' };
    // paper white: bright pixels outside the dark area
    const ech = []; for (let j = 0; j < Hh; j += 3) for (let i = 0; i < W; i += 3) { const x = i / ppm - X, y = j / ppm - Y, [ax, ay] = paysage ? [y, x] : [x, y]; if ((Math.abs(ax) > 40 || Math.abs(ay) > 53) && img[j * W + i] >= 0) ech.push(img[j * W + i]); }
    ech.sort((a, b) => a - b); const blanc = ech[Math.floor(ech.length * 0.9)] || 0; if (blanc < 60) return { ok: false, raison: 'too dark' };
    const seuil = blanc * 0.42, noir = new Uint8Array(W * Hh); for (let i = 0; i < noir.length; i++) noir[i] = img[i] >= 0 && img[i] < seuil ? 1 : 0;
    // dark blobs that look like a 6 mm square
    const lab = new Int32Array(W * Hh), blobs = [], pile = [];
    for (let i0 = 0; i0 < noir.length; i0++) {
      if (!noir[i0] || lab[i0]) continue; const id = blobs.length + 1; lab[i0] = id; pile.push(i0);
      let n = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
      while (pile.length) { const p = pile.pop(), x = p % W, y = (p - x) / W; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (const q of [p - 1, p + 1, p - W, p + W]) if (q >= 0 && q < noir.length && noir[q] && !lab[q] && Math.abs((q % W) - x) <= 1) { lab[q] = id; pile.push(q); } }
      const bw = (x1 - x0 + 1) / ppm, bh = (y1 - y0 + 1) / ppm, aire = n / ppm / ppm;
      blobs.push(aire > 22 && aire < 50 && bw > 4.5 && bw < 7.6 && bh > 4.5 && bh < 7.6 && Math.abs(bw - bh) < 1.3 && n / ((x1 - x0 + 1) * (y1 - y0 + 1)) > 0.72 ? { x0, x1, y0, y1 } : null);
    }
    const attendus = MARQ.map(rot), trouves = [];
    for (const e of attendus) {
      let best = null, bd = 13;
      for (const b of blobs) if (b) { const cx = ((b.x0 + b.x1) / 2) / ppm - X, cy = ((b.y0 + b.y1) / 2) / ppm - Y, d = Math.hypot(cx - e[0], cy - e[1]); if (d < bd) { bd = d; best = b; } }
      if (!best) return { ok: false, raison: 'markers not found', duree_ms: Math.round(performance.now() - t0) };
      // weighted centroid (darkness), in the rectified view, then back to image pixels
      let sw2 = 0, sx = 0, sy = 0; const m = ppm;
      for (let j = Math.max(0, best.y0 - m); j <= Math.min(Hh - 1, best.y1 + m); j++) for (let i = Math.max(0, best.x0 - m); i <= Math.min(W - 1, best.x1 + m); i++) {
        const v = img[j * W + i]; if (v < 0) continue; const wv = Math.max(0, Math.min(1, (blanc * 0.8 - v) / (blanc * 0.6))); sw2 += wv; sx += wv * i; sy += wv * j; }
      trouves.push(ap(H0, [sx / sw2 / ppm - X, sy / sw2 / ppm - Y]));
    }
    // true homography image → mm (image-aligned frame)
    const H1 = homographie(trouves, attendus); if (!H1) return { ok: false, raison: 'geometry' };
    const Hi = inverse(H1);
    // card edges in mm: points found in the image, mapped to mm, straight lines, corners
    const lignes = [0, 1, 2, 3].map(k => { const P = pointsCote(R, quad, k, { n: 36, demi: Math.max(8, L(quad[0], quad[1]) * 0.02), pas: 0.4 }); return P.length >= 12 ? droite(P.map(p => ap(H1, [p[1], p[2]]))) : null; });
    const base = { ok: true, paysage, H: H1, marqueurs: trouves.map(p => p.map(v => Math.round(v))), duree_ms: 0 };
    // colour: white patch (paper) and grey patches, both rows
    const patch = (x, y) => { const s = [0, 0, 0]; let n = 0; for (let a = -2.5; a <= 2.5; a += 0.5) for (let b = -1.5; b <= 1.5; b += 0.5) { const q = rot([x + a, y + b]), p = ap(Hi, q), c = R.rgb(p[0], p[1]); if (c) { s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; n++; } } return n ? s.map(v => v / n) : null; };
    const rangs = [-57, 57].map(y => PATCH_X.map(x => patch(x, y)));
    const blancs = rangs.map(r => r[0]).filter(Boolean);
    if (blancs.length) {
      const m = [0, 1, 2].map(c => blancs.reduce((s, p) => s + p[c], 0) / blancs.length), lum = (m[0] + m[1] + m[2]) / 3;
      base.blanc = m.map(Math.round);
      base.gains = m.map(v => +Math.max(0.75, Math.min(1.33, lum / Math.max(1, v))).toFixed(3));
      const lu = blancs.map(p => (p[0] + p[1] + p[2]) / 3); base.lumiereInegale = blancs.length === 2 ? +(Math.abs(lu[0] - lu[1]) / Math.max(lu[0], lu[1])).toFixed(2) : null;
      const gris = rangs.flatMap(r => r.slice(1)).filter(Boolean).map(p => (p[0] + p[1] + p[2]) / 3 / lum); base.gris = gris.map(v => +v.toFixed(2));
    }
    if (lignes.some(l => !l)) return { ...base, taille: null, raison: 'card edges not found', duree_ms: Math.round(performance.now() - t0) };
    const C = [inter(lignes[3], lignes[0]), inter(lignes[0], lignes[1]), inter(lignes[1], lignes[2]), inter(lignes[2], lignes[3])];
    if (C.some(c => !c)) return { ...base, taille: null, raison: 'card edges not found' };
    let w1 = L(C[0], C[1]), w2 = L(C[3], C[2]), h1 = L(C[0], C[3]), h2 = L(C[1], C[2]);
    if (paysage) [w1, w2, h1, h2] = [h1, h2, w1, w2];
    const w = (w1 + w2) / 2, h = (h1 + h2) / 2, res = Math.max(...lignes.map(l => l.res));
    // nearest standard size
    const cand = FORMATS.map(f => ({ ...f, dw: w - f.w, dh: h - f.h })).map(f => ({ ...f, p: Math.max(Math.abs(f.dw), Math.abs(f.dh)) + (f.dw > 1 || f.dh > 1 ? 3 : 0) })).sort((a, b) => a.p - b.p);
    const f = cand[0], ecart = Math.max(Math.abs(f.dw), Math.abs(f.dh));
    let verdict;
    if (ecart > 4) verdict = 'non-standard';
    else if (f.dw < -0.6 || f.dh < -0.6) verdict = f.dw < -1.2 || f.dh < -1.2 ? 'trimmed' : 'maybe-trimmed';
    else if (f.dw > 0.8 || f.dh > 0.8) verdict = 'larger';
    else verdict = 'standard';
    return { ...base, largeur: +w.toFixed(2), hauteur: +h.toFixed(2), conicite: +Math.max(Math.abs(w1 - w2), Math.abs(h1 - h2)).toFixed(2), residu_mm: +res.toFixed(3),
      format: f.nom, format_mm: [f.w, f.h], ecart_mm: [+f.dw.toFixed(2), +f.dh.toFixed(2)], verdict, duree_ms: Math.round(performance.now() - t0) };
  }
  /* multiply the colour channels (white balance from the sheet) */
  function appliquerGains(canvas, g) {
    if (!g || g.every(v => Math.abs(v - 1) < 0.01)) return;
    const c = canvas.getContext('2d'), im = c.getImageData(0, 0, canvas.width, canvas.height), d = im.data;
    for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; d[i] = Math.min(255, d[i] * g[0]); d[i + 1] = Math.min(255, d[i + 1] * g[1]); d[i + 2] = Math.min(255, d[i + 2] * g[2]); }
    c.putImageData(im, 0, 0);
  }

  /* ---------- sleeve / toploader: a line parallel to each card edge, 1–9 mm outside, at a constant distance ---------- */
  function etui(canvas, quad, fe) {
    // with the reference sheet, the edge of its dark area is a line parallel to the card too: ignored
    const exclure = fe && fe.H ? (pt) => { const m = ap(fe.H, pt), [ax, ay] = fe.paysage ? [m[1], m[0]] : m; return Math.abs(Math.abs(ax) - 38) < 1.2 || Math.abs(Math.abs(ay) - 51) < 1.2; } : null;
    const xs = quad.map(p => p[0]), ys = quad.map(p => p[1]), ppm = ((L(quad[0], quad[1]) + L(quad[3], quad[2])) / 2 + (L(quad[0], quad[3]) + L(quad[1], quad[2])) / 2) / (63.2 + 88.4);
    const R = lecteur(canvas, Math.min(...xs) - 11 * ppm, Math.min(...ys) - 11 * ppm, Math.max(...xs) + 11 * ppm, Math.max(...ys) + 11 * ppm); if (!R) return null;
    const cotes = [0, 1, 2, 3].map(k => {
      const a = quad[k], b = quad[(k + 1) % 4], l = L(a, b), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], no = [u[1], -u[0]], dist = [];
      let nPos = 0;
      for (let i = 0; i < 30; i++) {
        const t = 0.2 + 0.6 * i / 29, c = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], g = [];
        for (let s = 0.4; s <= 9.6; s += 0.1) g.push(R.gris(c[0] + no[0] * s * ppm, c[1] + no[1] * s * ppm));
        if (g.some(v => v == null)) continue; nPos++;
        const sm = g.map((_, j) => (g[Math.max(0, j - 1)] + g[j] + g[Math.min(g.length - 1, j + 1)]) / 3), gr = sm.map((_, j) => j && j < sm.length - 1 ? Math.abs(sm[j + 1] - sm[j - 1]) : 0);
        const bruit = median(gr.slice()) || 0.5;
        for (let j = 6; j < gr.length - 2; j++) if (gr[j] > Math.max(5, bruit * 4) && gr[j] >= gr[j - 1] && gr[j] >= gr[j + 1]) {
          const s = 0.4 + j * 0.1; if (exclure && exclure([c[0] + no[0] * s * ppm, c[1] + no[1] * s * ppm])) continue; dist.push(s); }
      }
      // most frequent distance (±0.25 mm), share of positions showing it
      let best = null, part = 0;
      for (let s = 1; s <= 9; s += 0.1) { const n = new Set(); dist.forEach(v => { if (Math.abs(v - s) <= 0.25) n.add(v); }); const p = nPos ? Math.min(1, dist.filter(v => Math.abs(v - s) <= 0.25).length / nPos) : 0; if (p > part) { part = p; best = s; } }
      return { distance_mm: best == null ? null : +best.toFixed(1), part: +part.toFixed(2) };
    });
    const nets = cotes.filter(c => c.part >= 0.6).length;
    return { detecte: nets >= 3, cotes };
  }

  /* ---------- background contrast: the card edge must stand out from what lies just outside it, all around ----------
     Returns, for 40 places along the outline (corners included), the colour difference between the card's outer band and the background next to it. */
  function contrasteFond(canvas, quad) {
    const xs = quad.map(p => p[0]), ys = quad.map(p => p[1]), ppm = ((L(quad[0], quad[1]) + L(quad[3], quad[2])) / 2 + (L(quad[0], quad[3]) + L(quad[1], quad[2])) / 2) / (63.2 + 88.4);
    const R = lecteur(canvas, Math.min(...xs) - 6 * ppm, Math.min(...ys) - 6 * ppm, Math.max(...xs) + 6 * ppm, Math.max(...ys) + 6 * ppm); if (!R) return null;
    const d2 = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]);
    const medP = a => [0, 1, 2].map(c => median(a.map(p => p[c])));
    const vals = [];
    for (let k = 0; k < 4; k++) {
      const a = quad[k], b = quad[(k + 1) % 4], l = L(a, b), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], no = [u[1], -u[0]];
      for (let i = 0; i < 10; i++) {
        const t = 0.06 + 0.88 * i / 9, c = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], ins = [], out = [];
        for (let s = -1.5; s <= 1.5; s += 0.5) { const cc = [c[0] + u[0] * s * ppm, c[1] + u[1] * s * ppm];
          for (const q of [0.8, 1.2, 1.6]) { const p = R.rgb(cc[0] - no[0] * q * ppm, cc[1] - no[1] * q * ppm); if (p) ins.push(p); }
          for (const q of [1.5, 2.2, 3]) { const p = R.rgb(cc[0] + no[0] * q * ppm, cc[1] + no[1] * q * ppm); if (p) out.push(p); } }
        if (ins.length > 4 && out.length > 4) vals.push({ k, t: +t.toFixed(2), d: d2(medP(ins), medP(out)) });
      }
    }
    if (!vals.length) return null;
    const ds = vals.map(v => v.d).sort((x, y) => x - y);
    return { min: ds[0], p10: ds[Math.floor(ds.length * 0.1)], med: ds[ds.length >> 1], faibles: vals.filter(v => v.d < 45).map(v => ({ cote: ['top', 'right', 'bottom', 'left'][v.k], t: v.t, d: v.d })) };
  }

  /* ---------- bowed / warped card ----------
     A raised point moves sideways in a tilted view (by height × sin(tilt)); an edge that is straight in the flat view but
     curved in a tilted view is not lying flat. Sagitta (bulge at mid-length) of each edge, in mm. */
  function sagittas(canvas, quad) {
    const xs = quad.map(p => p[0]), ys = quad.map(p => p[1]), mg = Math.max(...[0, 1, 2, 3].map(k => L(quad[k], quad[(k + 1) % 4]))) * 0.04 + 8;
    const R = lecteur(canvas, Math.min(...xs) - mg, Math.min(...ys) - mg, Math.max(...xs) + mg, Math.max(...ys) + mg); if (!R) return null;
    return [0, 1, 2, 3].map(k => {
      const a = quad[k], b = quad[(k + 1) % 4], l = L(a, b), P = pointsCote(R, quad, k, { n: 31, t0: 0.1, t1: 0.9, demi: Math.max(6, l * 0.03), pas: 0.5 });
      if (P.length < 18) return null;
      const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], no = [u[1], -u[0]];
      // offset along the normal, quadratic fit e(t) = c0 + c1 t + c2 t² (least squares), sagitta = deviation from the chord at mid-length
      const T = P.map(p => p[0] - 0.5), E = P.map(p => (p[1] - a[0]) * no[0] + (p[2] - a[1]) * no[1]);
      const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
      T.forEach((t, i) => { const r = [1, t, t * t]; for (let x = 0; x < 3; x++) { v[x] += r[x] * E[i]; for (let y = 0; y < 3; y++) M[x][y] += r[x] * r[y]; } });
      const c = resoudre(M, v); if (!c) return null;
      const sag = -c[2] * 0.25, mmParPx = (k % 2 ? 88.4 : 63.2) / l; // e(±0.5) vs e(0): bulge outward positive
      return +(sag * mmParPx).toFixed(3);
    });
  }
  /* views: [{ canvas, quad, tilt (deg), dir: 'left'|'right'|'top'|'bottom' }]; flat: { canvas, quad } */
  function bombement(plat, vues) {
    const s0 = plat ? sagittas(plat.canvas, plat.quad) : null; if (!s0) return null;
    const est = [];
    for (const v of vues) {
      if (!v || !v.canvas || !v.canvas.width) continue;
      const s = sagittas(v.canvas, v.quad); if (!s) continue;
      const cotes = v.dir === 'left' || v.dir === 'right' ? [1, 3] : [0, 2], sin = Math.sin(Math.max(15, v.tilt || 30) * Math.PI / 180);
      const h = cotes.map(k => s[k] != null && s0[k] != null ? Math.abs(s[k] - s0[k]) / sin : null).filter(x => x != null);
      if (h.length) est.push({ dir: v.dir, hauteur_mm: +Math.max(...h).toFixed(2) });
    }
    if (!est.length) return { plat: s0, vues: [] };
    const hs = est.map(e => e.hauteur_mm).sort((a, b) => b - a), h = hs.length >= 3 ? hs[1] : hs[0];
    return { plat: s0, vues: est, hauteur_mm: h, niveau: h >= 2.5 ? 'strong' : h >= 1.2 ? 'slight' : 'flat' };
  }

  /* ---------- several frames of the same close-up, aligned (translation) and averaged ---------- */
  function fusionner(cs) {
    cs = cs.filter(c => c && c.width > 16 && c.height > 16);
    if (cs.length < 2) return { canvas: cs[0] || null, n: cs.length, decalages: [] };
    const ref = cs[0], w = ref.width, h = ref.height, D = cs.map(c => c.getContext('2d').getImageData(0, 0, c.width, c.height));
    const gris = im => { const g = new Float32Array(im.width * im.height), d = im.data; for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; return g; };
    const G = D.map(gris), f = 4, red = (g, W, H) => { const w2 = Math.floor(W / f), h2 = Math.floor(H / f), r = new Float32Array(w2 * h2); for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { let s = 0; for (let b = 0; b < f; b++) for (let a = 0; a < f; a++) s += g[(y * f + b) * W + x * f + a]; r[y * w2 + x] = s / f / f; } return { r, w2, h2 }; };
    const P0 = red(G[0], w, h);
    const sad = (A, Aw, B, Bw, Bh, dx, dy, x0, x1, y0, y1, st) => { let s = 0, n = 0; for (let y = y0; y < y1; y += st) for (let x = x0; x < x1; x += st) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= Bw || Y >= Bh) continue; s += Math.abs(A[y * Aw + x] - B[Y * Bw + X]); n++; } return n > 50 ? s / n : 1e9; };
    const acc = new Float32Array(w * h * 3), cnt = new Float32Array(w * h), decalages = [];
    const ajoute = (im, dx, dy) => { const d = im.data, W = im.width, H = im.height;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W - 1 || Y >= H - 1) continue;
        const xi = X | 0, yi = Y | 0, fx = X - xi, fy = Y - yi, p = (yi * W + xi) * 4, o = y * w + x;
        for (let c = 0; c < 3; c++) acc[o * 3 + c] += (d[p + c] * (1 - fx) + d[p + 4 + c] * fx) * (1 - fy) + (d[p + W * 4 + c] * (1 - fx) + d[p + W * 4 + 4 + c] * fx) * fy;
        cnt[o]++; } };
    ajoute(D[0], 0, 0);
    let moy0 = 0; for (let i = 0; i < G[0].length; i += 13) moy0 += G[0][i]; moy0 /= Math.ceil(G[0].length / 13);
    for (let k = 1; k < cs.length; k++) {
      const W = D[k].width, H = D[k].height, Pk = red(G[k], W, H);
      const x0 = Math.floor(P0.w2 * 0.2), x1 = Math.ceil(P0.w2 * 0.8), y0 = Math.floor(P0.h2 * 0.2), y1 = Math.ceil(P0.h2 * 0.8);
      let b = { dx: 0, dy: 0, v: 1e9 };
      for (let dy = -12; dy <= 12; dy++) for (let dx = -12; dx <= 12; dx++) { const v = sad(P0.r, P0.w2, Pk.r, Pk.w2, Pk.h2, dx, dy, x0, x1, y0, y1, 2); if (v < b.v) b = { dx, dy, v }; }
      // refine at full resolution, then sub-pixel (parabola)
      const X0 = Math.floor(w * 0.3), X1 = Math.ceil(w * 0.7), Y0 = Math.floor(h * 0.3), Y1 = Math.ceil(h * 0.7), V = {};
      let fb = { dx: b.dx * f, dy: b.dy * f, v: 1e9 };
      for (let dy = b.dy * f - 4; dy <= b.dy * f + 4; dy++) for (let dx = b.dx * f - 4; dx <= b.dx * f + 4; dx++) { const v = sad(G[0], w, G[k], W, H, dx, dy, X0, X1, Y0, Y1, 2); V[dx + ',' + dy] = v; if (v < fb.v) fb = { dx, dy, v }; }
      const pa = (m, c, p) => { const den = m - 2 * c + p; return den > 0 ? 0.5 * (m - p) / den : 0; };
      const sx = pa(V[(fb.dx - 1) + ',' + fb.dy] ?? fb.v, fb.v, V[(fb.dx + 1) + ',' + fb.dy] ?? fb.v), sy = pa(V[fb.dx + ',' + (fb.dy - 1)] ?? fb.v, fb.v, V[fb.dx + ',' + (fb.dy + 1)] ?? fb.v);
      // kept only when the match is clearly better than a 3-pixel misalignment (sharp, same content) and not far off
      const vDecale = sad(G[0], w, G[k], W, H, fb.dx + 3, fb.dy + 3, X0, X1, Y0, Y1, 2);
      const ok = fb.v < vDecale * 0.8 && fb.v < Math.max(8, moy0 * 0.15) && Math.abs(fb.dx) < w * 0.15 && Math.abs(fb.dy) < h * 0.15;
      decalages.push({ dx: +(fb.dx + sx).toFixed(2), dy: +(fb.dy + sy).toFixed(2), ecart: +fb.v.toFixed(1), decale: +vDecale.toFixed(1), garde: ok });
      if (ok) ajoute(D[k], fb.dx + sx, fb.dy + sy);
    }
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const oc = out.getContext('2d'), od = oc.createImageData(w, h);
    for (let o = 0; o < w * h; o++) { const n = cnt[o] || 1; od.data[o * 4] = acc[o * 3] / n; od.data[o * 4 + 1] = acc[o * 3 + 1] / n; od.data[o * 4 + 2] = acc[o * 3 + 2] / n; od.data[o * 4 + 3] = 255; }
    oc.putImageData(od, 0, 0);
    return { canvas: out, n: 1 + decalages.filter(d => d.garde).length, decalages };
  }

  /* ---------- print lines: a thin line at the same place in both opposite plain borders ----------
     canvas: assembled card image; rect: { mx, my, W, H } card in it; bords: border widths in px { l, r, t, b } */
  function lignesImpression(canvas, rect, bords) {
    if (!rect || !bords) return [];
    const { mx, my, W, H } = rect, d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data, Wt = canvas.width;
    const g = (x, y) => { const i = (Math.round(y) * Wt + Math.round(x)) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
    const out = [];
    const chercher = (horiz) => {
      // horizontal line: rows, compared in the left and the right border; vertical: columns, top and bottom borders
      const A = horiz ? bords.l : bords.t, B = horiz ? bords.r : bords.b, n = horiz ? H : W;
      if (Math.min(A, B) < Math.min(W, H) * 0.025) return; // thin border: nothing reliable to compare
      const prof = (cote) => { const e = cote ? B : A, p = new Float32Array(n);
        for (let s = 0; s < n; s++) { let sum = 0, k = 0; for (let q = e * 0.25; q < e * 0.75; q += 1) { const x = horiz ? (cote ? mx + W - 1 - q : mx + q) : mx + s, y = horiz ? my + s : (cote ? my + H - 1 - q : my + q); sum += g(x, y); k++; } p[s] = sum / Math.max(1, k); }
        // thin feature: value minus local median (±6 px)
        return p.map((v, s) => { const f = []; for (let j = s - 6; j <= s + 6; j++) if (j >= 0 && j < n && Math.abs(j - s) > 1) f.push(p[j]); f.sort((x, y) => x - y); return v - f[f.length >> 1]; }); };
      const a = prof(0), b = prof(1), lo = Math.round(n * 0.06), hi = Math.round(n * 0.94);
      const mad = arr => { const v = Array.from(arr.slice(lo, hi)).map(Math.abs).sort((x, y) => x - y); return v[v.length >> 1] || 0.5; };
      const sa = Math.max(0.6, mad(a) * 1.48), sb = Math.max(0.6, mad(b) * 1.48);
      for (let s = lo; s < hi; s++) {
        const za = a[s] / sa, zb = b[s] / sb;
        if (Math.abs(za) > 6 && Math.abs(zb) > 6 && Math.sign(za) === Math.sign(zb) && Math.abs(za) >= Math.abs(a[s - 1] / sa) && Math.abs(za) >= Math.abs(a[s + 1] / sa)) {
          if (out.some(o => o.horiz === horiz && Math.abs(o.pos - s) < 8)) continue;
          out.push({ horiz, pos: s, x: horiz ? 0.5 : (mx + s) / canvas.width, y: horiz ? (my + s) / canvas.height : 0.5, force: +Math.min(Math.abs(za), Math.abs(zb)).toFixed(1), clair: za > 0 });
        }
      }
    };
    chercher(true); chercher(false);
    return out.length > 3 ? [] : out; // many "lines" = a printed pattern in the border, not a defect
  }

  /* ---------- defects circled on the card image ----------
     defauts: [{ x, y (fractions of the image), r (fraction of the card width), type, numero, grave, horiz? }] */
  function annoter(canvas, defauts, maxCote = 1100) {
    const k = Math.min(1, maxCote / Math.max(canvas.width, canvas.height)), out = document.createElement('canvas');
    out.width = Math.round(canvas.width * k); out.height = Math.round(canvas.height * k);
    const c = out.getContext('2d'); c.drawImage(canvas, 0, 0, out.width, out.height);
    const u = Math.min(out.width, out.height);
    for (const d of defauts) {
      const x = d.x * out.width, y = d.y * out.height, col = d.grave ? '#FF7D6B' : '#FFB224';
      c.lineWidth = Math.max(3, u * 0.006); c.strokeStyle = '#000a';
      const trace = () => { c.beginPath();
        if (d.type === 'print') { if (d.horiz) { c.moveTo(out.width * 0.03, y); c.lineTo(out.width * 0.97, y); } else { c.moveTo(x, out.height * 0.03); c.lineTo(x, out.height * 0.97); } }
        else if (d.type === 'edge') { const L = d.r ? 0.12 : 0.3; c.ellipse(x, y, d.horiz ? u * L : u * 0.05, d.horiz ? u * 0.05 : u * L, 0, 0, 7); } // a tear is one spot, wear runs along the edge
        else c.arc(x, y, Math.max(u * 0.03, (d.r || 0.05) * u), 0, 7);
        c.stroke(); };
      c.lineWidth = Math.max(5, u * 0.01); c.strokeStyle = '#000b'; if (d.type === 'print' || d.deduit) c.setLineDash([u * 0.02, u * 0.015]); trace();
      c.lineWidth = Math.max(3, u * 0.006); c.strokeStyle = col; if (d.deduit) c.setLineDash([u * 0.02, u * 0.015]); trace(); c.setLineDash([]);
      if (d.numero) { const lx = Math.min(out.width - u * 0.05, Math.max(u * 0.05, x + (d.type === 'print' ? u * 0.06 : 0))), ly = Math.min(out.height - u * 0.05, Math.max(u * 0.05, y - (d.type === 'edge' || d.type === 'print' ? u * 0.06 : (d.r || 0.05) * u + u * 0.04)));
        c.fillStyle = col; c.beginPath(); c.arc(lx, ly, u * 0.035, 0, 7); c.fill();
        c.fillStyle = '#000'; c.font = `700 ${Math.round(u * 0.045)}px Inter, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(d.numero), lx, ly + 1); }
    }
    return out;
  }

  window.Mesure = { feuille, contrasteFond, appliquerGains, etui, sagittas, bombement, fusionner, lignesImpression, annoter, homographie, _pointsCote: pointsCote, FORMATS };
})();
