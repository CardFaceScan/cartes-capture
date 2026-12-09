/* Assembly of one card face from the captured views (flat overview + lamp circle views):
   perspective correction, fine registration, glare repair of the flat photo only, surface map
   (scratches, creases) and centering. Runs in the browser, no network. Exposed as window.Assemblage. */
(function () {
  const MARGE = 0.04;
  const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

  function dimensions(q0, sortie) {
    const L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const h = Math.max(L(q0[0], q0[3]), L(q0[1], q0[2])), w = Math.max(L(q0[0], q0[1]), L(q0[3], q0[2])), paysage = w > h;
    let [W, H] = sortie; if (paysage) [W, H] = [H, W];
    const e = Math.min(1, Math.max(h, w) / Math.max(W, H) * 1.15);
    return { W: Math.round(W * e), H: Math.round(H * e), paysage };
  }

  /* Luminance plane and its local detail (luminance minus a box blur), used for registration. */
  function plan(d, w, h) { const g = new Float32Array(w * h); for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = lum(d, i); return g; }
  function flouBoite(g, w, h, r) { // box blur via an integral image, edges clamped
    const I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
    const o = new Float32Array(w * h);
    for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1); for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      o[y * w + x] = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0)); } }
    return o;
  }
  function detail(g, w, h, r) { const b = flouBoite(g, w, h, r), o = new Float32Array(w * h); for (let i = 0; i < o.length; i++) o[i] = g[i] - b[i]; return o; }

  /* Fine registration of a view on the base: best shift of 3×3 tiles (normalised correlation of local detail,
     insensitive to the lamp), then an affine fit. Returns the warped RGBA data and a quality score. */
  function recaler(Bd, Vd, W, H) {
    const s = 2, w = Math.floor(W / s), h = Math.floor(H / s); // half resolution for the search
    const reduit = d => { const g = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = lum(d, ((y * s) * W + x * s) * 4); return g; };
    const a = detail(reduit(Bd), w, h, 6), b = detail(reduit(Vd), w, h, 6);
    const pts = [], R = 14;
    for (let ty = 0; ty < 3; ty++) for (let tx = 0; tx < 3; tx++) {
      const x0 = Math.round(w * (0.1 + 0.28 * tx)), y0 = Math.round(h * (0.1 + 0.28 * ty)), tw = Math.round(w * 0.24), th = Math.round(h * 0.24);
      const ncc = (dx, dy, pas) => {
        let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
        for (let y = y0; y < y0 + th; y += pas) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let x = x0; x < x0 + tw; x += pas) { const xx = x + dx; if (xx < 0 || xx >= w) continue;
          const p = a[y * w + x], q = b[yy * w + xx]; n++; sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q; } }
        if (n < 50) return -1; const va = saa - sa * sa / n, vb = sbb - sb * sb / n; return va > 1e-3 && vb > 1e-3 ? (sab - sa * sb / n) / Math.sqrt(va * vb) : -1;
      };
      let best = [0, 0, -2];
      for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) { const c = ncc(dx, dy, 3); if (c > best[2]) best = [dx, dy, c]; }
      const [bx, by] = best;
      for (let dy = by - 2; dy <= by + 2; dy++) for (let dx = bx - 2; dx <= bx + 2; dx++) { const c = ncc(dx, dy, 2); if (c > best[2]) best = [dx, dy, c]; }
      if (best[2] > 0.35) pts.push({ x: (x0 + tw / 2) * s, y: (y0 + th / 2) * s, dx: best[0] * s, dy: best[1] * s, c: best[2] });
    }
    const qualite = pts.length ? pts.reduce((t, p) => t + p.c, 0) / 9 : 0;
    if (pts.length < 4) return { d: null, qualite };
    // affine fit: X' = a0 + a1 x + a2 y (shift field), least squares, one pass of outlier removal
    const fit = P => {
      const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0];
      for (const p of P) { const v = [1, p.x, p.y]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) M[i][j] += v[i] * v[j]; bx[i] += v[i] * p.dx; by[i] += v[i] * p.dy; } }
      const sol = (A, b) => { A = A.map(r => r.slice()); b = b.slice(); for (let c = 0; c < 3; c++) { let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]]; if (Math.abs(A[c][c]) < 1e-9) return [0, 0, 0];
        for (let r = 0; r < 3; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 3; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; } } return b.map((v, i) => v / A[i][i]); };
      return [sol(M, bx), sol(M, by)];
    };
    let [fx, fy] = fit(pts);
    const res = p => Math.hypot(fx[0] + fx[1] * p.x + fx[2] * p.y - p.dx, fy[0] + fy[1] * p.x + fy[2] * p.y - p.dy);
    const bons = pts.filter(p => res(p) < 4); if (bons.length >= 4 && bons.length < pts.length) [fx, fy] = fit(bons);
    const o = new Uint8ClampedArray(Vd.length);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const X = x + fx[0] + fx[1] * x + fx[2] * y, Y = y + fy[0] + fy[1] * x + fy[2] * y, x0 = Math.floor(X), y0 = Math.floor(Y), k = (y * W + x) * 4;
      if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H - 1) { o[k] = o[k + 1] = o[k + 2] = 0; o[k + 3] = 0; continue; }
      const ax = X - x0, ay = Y - y0, p = (y0 * W + x0) * 4;
      for (let c = 0; c < 3; c++) o[k + c] = (Vd[p + c] * (1 - ax) + Vd[p + 4 + c] * ax) * (1 - ay) + (Vd[p + W * 4 + c] * (1 - ax) + Vd[p + W * 4 + 4 + c] * ax) * ay;
      o[k + 3] = 255;
    }
    return { d: o, qualite, tuiles: bons.length || pts.length };
  }

  /* Glare repair: only where the FLAT photo itself is the bright outlier compared with the other views.
     (A lamp reflection in another view must never change the flat photo.) */
  function corrigerReflets(B, autres, W, H) {
    const n = autres.length; if (n < 3) return 0;
    // glare-free estimate per pixel: a low percentile of the other views (glare only ever brightens)
    const est = new Uint8ClampedArray(W * H * 3), lb = new Float32Array(W * H), le = new Float32Array(W * H), vals = [[], [], [], []];
    for (let p = 0, i = 0; p < W * H; p++, i += 4) {
      for (const v of vals) v.length = 0;
      for (const d of autres) if (d[i + 3]) { vals[0].push(d[i]); vals[1].push(d[i + 1]); vals[2].push(d[i + 2]); vals[3].push(lum(d, i)); }
      lb[p] = lum(B, i);
      if (vals[0].length < 3) { le[p] = lb[p]; est[p * 3] = B[i]; est[p * 3 + 1] = B[i + 1]; est[p * 3 + 2] = B[i + 2]; continue; }
      const k = Math.floor((vals[0].length - 1) * 0.3);
      for (let c = 0; c < 3; c++) { vals[c].sort((x, y) => x - y); est[p * 3 + c] = vals[c][k]; }
      vals[3].sort((x, y) => x - y); le[p] = vals[3][k];
    }
    // decided on blurred images: a reflection is a smooth bright patch, not holo sparkle or print grain
    const fb = flouBoite(lb, W, H, 4), fe = flouBoite(le, W, H, 4), m = new Float32Array(W * H);
    for (let p = 0; p < m.length; p++) m[p] = fb[p] > 150 && fb[p] - fe[p] > 28 ? Math.min(1, (fb[p] - fe[p] - 28) / 20) : 0;
    const a = flouBoite(m, W, H, 5); // soft edges, no visible seam
    let corr = 0;
    for (let p = 0, i = 0; p < W * H; p++, i += 4) { const al = Math.min(1, a[p] * 1.5); if (al < 0.02) continue; corr++;
      for (let c = 0; c < 3; c++) B[i + c] = B[i + c] * (1 - al) + est[p * 3 + c] * al; }
    return corr / (W * H);
  }

  /* Surface map from the lamp views, at reduced size (≈700 px wide):
     each view divided by the flat photo removes the printed design; the slow sheen of the lamp is removed
     by subtracting a blur; what changes sharply with the light angle (scratch, crease, dent) stays.
     Then line-shaped marks are measured (length, touching the edge or not). */
  function carteSurface(B, vues, W, H) {
    const k = Math.min(1, 700 / W), w = Math.round(W * k), h = Math.round(H * k);
    const ech = d => { const g = new Float32Array(w * h), ok = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (Math.min(H - 1, Math.round(y / k)) * W + Math.min(W - 1, Math.round(x / k))) * 4; g[y * w + x] = lum(d, i); ok[y * w + x] = d[i + 3] ? 1 : 0; } return { g, ok }; };
    const b = ech(B).g, R = vues.map(ech);
    const rel = R.map(({ g, ok }) => { const r = new Float32Array(w * h); for (let i = 0; i < r.length; i++) r[i] = ok[i] ? Math.log((g[i] + 6) / (b[i] + 6)) : 0; const f = flouBoite(r, w, h, 9); for (let i = 0; i < r.length; i++) r[i] = ok[i] ? Math.abs(r[i] - f[i]) : 0; return r; });
    // printed edges of the flat photo: ink gloss differs from one ink to the next, so they count less
    const bf = flouBoite(b, w, h, 1), gr = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; gr[i] = Math.hypot(bf[i + 1] - bf[i - 1], bf[i + w] - bf[i - w]); }
    const grD = new Float32Array(w * h); // printed edges, widened by 2 px (the views are aligned to about a pixel)
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { let m = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const g = gr[(y + dy) * w + x + dx]; if (g > m) m = g; } grD[y * w + x] = m; }
    const mx = Math.round(w * MARGE / (1 + 2 * MARGE)), my = Math.round(h * MARGE / (1 + 2 * MARGE)), cw = w - 2 * mx, ch = h - 2 * my;
    const v = new Float32Array(w * h), brut = new Float32Array(w * h), n = rel.length, buf = new Float32Array(n);
    const bx = Math.round(cw * 0.022), by = Math.round(ch * 0.016); // the card outline itself is not surface
    for (let y = my + by; y < h - my - by; y++) for (let x = mx + bx; x < w - mx - bx; x++) {
      const i = y * w + x; for (let j = 0; j < n; j++) buf[j] = rel[j][i];
      const t = Array.from(buf).sort((a, c) => c - a), s = n >= 3 ? t[1] : t[0]; // seen in at least two light directions
      brut[i] = s; v[i] = s / (1 + (grD[i] / 30) ** 2);
    }
    // threshold relative to the card's own texture (holo, print grain): robust noise level
    const ech2 = []; for (let i = 0; i < brut.length; i += 7) if (brut[i] > 0) ech2.push(brut[i]); ech2.sort((a, c) => a - c); // noise level measured before the printed edges are discounted
    const bruit = ech2.length ? ech2[Math.floor(ech2.length * 0.9)] : 0.02, seuil = Math.max(0.045, bruit * 2.2);
    const masque = new Uint8Array(w * h); for (let i = 0; i < v.length; i++) if (v[i] > seuil) masque[i] = 1;
    // connected marks: keep the line-shaped ones (length, slenderness)
    const lab = new Int32Array(w * h), marques = [], pile = [];
    for (let i0 = 0; i0 < masque.length; i0++) {
      if (!masque[i0] || lab[i0]) continue;
      const id = marques.length + 1; lab[i0] = id; pile.push(i0); const P = [];
      while (pile.length) { const p = pile.pop(); P.push(p); const x = p % w, y = (p - x) / w;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = yy * w + xx; if (masque[q] && !lab[q]) { lab[q] = id; pile.push(q); } } }
      if (P.length < 8) { marques.push(null); continue; }
      let sx = 0, sy = 0; for (const p of P) { sx += p % w; sy += (p - p % w) / w; } sx /= P.length; sy /= P.length;
      let cxx = 0, cyy = 0, cxy = 0; for (const p of P) { const dx = p % w - sx, dy = (p - p % w) / w - sy; cxx += dx * dx; cyy += dy * dy; cxy += dx * dy; } cxx /= P.length; cyy /= P.length; cxy /= P.length;
      const tr = cxx + cyy, det = cxx * cyy - cxy * cxy, l1 = tr / 2 + Math.sqrt(Math.max(0, tr * tr / 4 - det)), l2 = Math.max(1e-6, tr - l1);
      const long = Math.sqrt(12 * l1), larg = Math.sqrt(12 * l2);
      let bordProche = false; for (const p of P) { const x = p % w, y = (p - x) / w; if (x - mx < cw * 0.04 || mx + cw - x < cw * 0.04 || y - my < ch * 0.03 || my + ch - y < ch * 0.03) { bordProche = true; break; } }
      marques.push({ long: long / ch, finesse: long / Math.max(1, larg), aire: P.length / (cw * ch), bordProche, x: sx / w, y: sy / h });
    }
    const lignes = marques.filter(m => m && m.long >= 0.035 && m.finesse >= 3.5);
    const taches = marques.filter(m => m && m.aire >= 0.0015 && m.finesse < 3.5);
    const pli = lignes.filter(m => m.long >= 0.08 && m.bordProche).sort((a, c) => c.long - a.long)[0] || null;
    // display: dark = strong mark; line marks drawn darker
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const oc = out.getContext('2d'), od = oc.createImageData(w, h);
    const garde = new Set(); marques.forEach((m, j) => { if (m && (lignes.includes(m) || taches.includes(m))) garde.add(j + 1); });
    for (let i = 0; i < v.length; i++) { let val = 255 - Math.min(170, v[i] / seuil * 60); if (garde.has(lab[i])) val = 30; od.data[i * 4] = od.data[i * 4 + 1] = od.data[i * 4 + 2] = val; od.data[i * 4 + 3] = 255; }
    oc.putImageData(od, 0, 0);
    return { canvas: out, lignes: lignes.map(m => ({ long: +m.long.toFixed(3), bord: m.bordProche, x: +m.x.toFixed(2), y: +m.y.toFixed(2) })), taches: taches.length,
      longueurTotale: +lignes.reduce((t, m) => t + m.long, 0).toFixed(3), pli: pli ? { long: +pli.long.toFixed(3), x: +pli.x.toFixed(2), y: +pli.y.toFixed(2) } : null, seuil: +seuil.toFixed(3) };
  }

  /* opts: { sortie: [W, H], zoomCoin: function } ; F: { vues: { centre, s0…s7 }, coins } */
  function assemblerFace(F, opts) {
    // outlines found on reduced live frames can be a few mm off: refine each one on the full photo first (two passes)
    for (const v of Object.values(F.vues)) if (v.quad && !v.affine && Etat.affiner) { try { const pay = dimensions(v.quad, opts.sortie).paysage; let q = Etat.affiner(v.canvas, v.quad, pay, { source: v.canvas }).quad; q = Etat.affiner(v.canvas, q, pay, { source: v.canvas }).quad; if (q.every(p => isFinite(p[0]) && isFinite(p[1]))) { v.quad0 = v.quad; v.quad = q; } v.affine = true; } catch (e) {} }
    const ids = Object.keys(F.vues), { W, H, paysage } = dimensions(F.vues.centre.quad, opts.sortie);
    const redr = ids.map(id => Etat.redresser(F.vues[id].canvas, F.vues[id].quad, paysage, { largeur: W, hauteur: H, marge: MARGE, source: F.vues[id].canvas }));
    const base = redr[ids.indexOf('centre')], ctx = base.getContext('2d'), Wt = base.width, Ht = base.height, od = ctx.getImageData(0, 0, Wt, Ht), B = od.data;
    const reg = {}, qualites = {};
    for (const [j, id] of ids.entries()) if (id !== 'centre') {
      const r = recaler(B, redr[j].getContext('2d').getImageData(0, 0, Wt, Ht).data, Wt, Ht);
      qualites[id] = +r.qualite.toFixed(2); if (r.d && r.qualite >= 0.45) reg[id] = r.d;
      redr[j].width = redr[j].height = 0;
    }
    const autres = Object.values(reg);
    const corrige = corrigerReflets(B, autres, Wt, Ht);
    ctx.putImageData(od, 0, 0);
    let surface = null;
    const L = Object.keys(reg).filter(id => F.vues[id].lampe).map(id => reg[id]);
    if (L.length >= 3) surface = carteSurface(B, L, Wt, Ht);
    const rect = { x: Math.round(W * MARGE), y: Math.round(H * MARGE), w: W, h: H }, coinsZoom = [];
    for (let i = 0; i < 4; i++) { const cv = (F.coins || [])[i]; if (!cv || !opts.zoomCoin) { coinsZoom.push(null); continue; } try { coinsZoom.push(opts.zoomCoin(base, rect, cv, i)); } catch (e) { console.error(e); coinsZoom.push(null); } }
    return { canvas: base, W, H, vues: ids.length, recalees: autres.length, qualites, corrige, surface: surface && surface.canvas, surfaceMesure: surface && { ...surface, canvas: undefined }, coinsZoom };
  }

  /* Centering: distance from each card edge to the inner printed frame.
     Works for wide borders and for the thin borders of full-art cards (silver, gold, holo):
     the inner frame is the depth where the most scan lines show a contrast peak at the same place,
     confirmed by the border band being more uniform than what lies beyond it. */
  function cadreInterieur(card) {
    const w = card.width, h = card.height, d = card.getContext('2d').getImageData(0, 0, w, h).data;
    const g = new Float32Array(w * h), c1 = new Float32Array(w * h), c2 = new Float32Array(w * h);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) { const r = d[i], v = d[i + 1], b = d[i + 2]; g[j] = 0.299 * r + 0.587 * v + 0.114 * b; c1[j] = r - v; c2[j] = b - (r + v) / 2; }
    const res = {}, C = {};
    for (const side of ['l', 'r', 't', 'b']) {
      const vert = side === 'l' || side === 'r', Ln = vert ? w : h, T = vert ? h : w, debut = (side === 'l' || side === 't');
      const at = (t, s) => { const p = debut ? s : Ln - 1 - s; return vert ? t * w + p : p * w + t; };
      // contrast over 3 px: a printed frame line is a short ramp after the warp, not a one-pixel step
      const grad = (t, s) => { const i = at(t, Math.max(0, s - 1)), j = at(t, s + 2); return Math.abs(g[i] - g[j]) + 0.5 * Math.abs(c1[i] - c1[j]) + 0.5 * Math.abs(c2[i] - c2[j]); };
      const s0 = Math.max(2, Math.floor(Ln * 0.006)), s1 = Math.floor(Ln * 0.2), lignes = [];
      for (let t = Math.floor(T * 0.12); t < T * 0.88; t += 3) lignes.push(t);
      // each scan line covers ±3 px around the depths of its 5 strongest contrast peaks (the frame line can be slightly
      // slanted after the warp); each line counts once per depth
      const couverture = new Float32Array(s1 + 4), picsParLigne = [];
      for (const t of lignes) {
        const pics = [];
        for (let s = s0 + 1; s < s1; s++) { const a = grad(t, s); if (a >= 18 && a >= grad(t, s - 1) && a >= grad(t, s + 1)) pics.push([a, s]); }
        pics.sort((x, y) => y[0] - x[0]); const top = pics.slice(0, 5).map(p => p[1]); picsParLigne.push(top);
        const vu = new Set(); for (const s of top) for (let k = -3; k <= 3; k++) vu.add(s + k);
        for (const s of vu) if (s >= 0 && s < couverture.length) couverture[s]++;
      }
      const chercher = (de, a, mini) => {
        for (let s = Math.max(s0 + 1, de); s < Math.min(s1, a); s++) if (couverture[s] / lignes.length >= mini) {
          let best = s; for (let k = s; k < Math.min(s1, s + 7); k++) if (couverture[k] > couverture[best]) best = k;
          const proches = picsParLigne.flatMap(top => top.filter(q => Math.abs(q - best) <= 3));
          return { pos: Math.round(proches.reduce((x, y) => x + y, 0) / Math.max(1, proches.length)) + 1, part: couverture[best] / lignes.length };
        }
        return null;
      };
      const bandeVar = (a, b) => { const m = []; for (const t of lignes) { let s = 0, n = 0; for (let q = a; q < b; q++) { s += g[at(t, q)]; n++; } m.push(s / n); } const mu = m.reduce((x, y) => x + y, 0) / m.length; return Math.sqrt(m.reduce((x, y) => x + (y - mu) ** 2, 0) / m.length); };
      // the border band (edge → line) must be more uniform along the edge than the band just inside
      const uniforme = pos => { if (pos <= 3) return true; const e = Math.max(1, Math.round(pos * 0.2)); return bandeVar(e, Math.max(e + 1, pos - e)) <= bandeVar(pos + 2, pos + 2 + Math.max(3, pos)) * 1.3 + 5; };
      C[side] = { chercher, uniforme, Ln };
      const r = chercher(0, s1, 0.5);
      res[side] = r ? r.pos : Math.round(Ln * 0.05); res[side + 'Auto'] = !!r && uniforme(r.pos); res[side + 'Part'] = r ? +r.part.toFixed(2) : 0;
    }
    // opposite sides of a card are cut from the same sheet: their borders are of similar width. When one side is missing or
    // implausible, look again near the width found on the opposite side, with a lower support threshold.
    // all four borders of a standard card are of comparable width: check top/bottom against the sides, and the reverse
    const reprendre = (a, ref) => { const r = C[a].chercher(Math.floor(ref / 1.8), Math.ceil(ref * 1.8 + 4), 0.22); if (r) { res[a] = r.pos; res[a + 'Auto'] = true; res[a + 'Part'] = +r.part.toFixed(2); res[a + 'Repris'] = true; } else res[a + 'Auto'] = false; };
    const hors = (v, ref) => v > ref * 1.8 + 4 || v < ref / 1.8 - 4;
    if (res.lAuto && res.rAuto && !hors(res.l, res.r)) { const m = (res.l + res.r) / 2; for (const a of ['t', 'b']) if (!res[a + 'Auto'] || hors(res[a], m)) reprendre(a, m); }
    else if (res.tAuto && res.bAuto && !hors(res.t, res.b)) { const m = (res.t + res.b) / 2; for (const a of ['l', 'r']) if (!res[a + 'Auto'] || hors(res[a], m)) reprendre(a, m); }
    for (const [a, b] of [['l', 'r'], ['r', 'l'], ['t', 'b'], ['b', 't']]) {
      if (!res[b + 'Auto']) continue;
      const ref = res[b], ok = res[a + 'Auto'] && res[a] < ref * 2.2 + 6 && res[a] > ref / 2.2 - 6;
      if (ok) continue;
      const r = C[a].chercher(Math.floor(ref / 2.2), Math.ceil(ref * 2.2 + 6), 0.3);
      if (r) { res[a] = r.pos; res[a + 'Auto'] = true; res[a + 'Part'] = +r.part.toFixed(2); res[a + 'Repris'] = true; }
    }
    return res;
  }
  function centrage(canvas, ratio) {
    const det = Etat.detecter(canvas, { ratio, tolerance: 0.03 });
    if (!det.formatOk || det.confiance < 0.45) return null;
    const card = Etat.redresser(canvas, det.quad, det.paysage), ins = cadreInterieur(card);
    if (!['l', 'r', 't', 'b'].every(k => ins[k + 'Auto'])) return { incomplet: true, ins };
    const W = card.width, H = card.height, r = Etat.ratios({ L: 0, R: W - 1, T: 0, B: H - 1, l: ins.l, r: W - 1 - ins.r, t: ins.t, b: H - 1 - ins.b });
    const fine = Math.max(ins.l, ins.r) < W * 0.035; // thin border: less precise, said so
    // a border only found on the second pass with weak support is usually a line of the picture (full-art, Prizm, Phoenix):
    // that axis is not measured rather than graded on a wrong border (Wembanyama Phoenix and Obi Toppin back, 9 Dec 2026)
    const faible = k => ins[k + 'Repris'] && ins[k + 'Part'] < 0.6;
    const gd = faible('l') || faible('r') ? null : r.gd, hb = faible('t') || faible('b') ? null : r.hb, v = [gd, hb].filter(x => x != null);
    if (!v.length) return { incomplet: true, ins, sansBordure: true };
    return { gd, hb, pire: Math.max(...v), autre: v.length > 1 ? Math.min(...v) : null, partiel: v.length < 2, bordureFine: fine, px: { l: ins.l, r: ins.r, t: ins.t, b: ins.b, w: W, h: H } };
  }

  window.Assemblage = { MARGE, assemblerFace, centrage, cadreInterieur, carteSurface, recaler, corrigerReflets };
})();
