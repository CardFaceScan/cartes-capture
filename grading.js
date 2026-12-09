/* Estimation hors ligne des sous-notes coins, bords et surface, sur l'image assemblée
   (carte redressée entourée d'une marge de fond connue). Indépendant de l'identification :
   fonctionne pour toute carte au format standard (sport, Pokémon…). Indicatif seulement. */
(function () {
  function stats(arr) { const s = arr.slice().sort((a, b) => a - b); return { med: s[s.length >> 1], p90: s[Math.floor(s.length * 0.9)] }; }

  /* canvas : image assemblée ; marge : part de fond de chaque côté (0,04) */
  function analyser(canvas, marge) {
    const Wt = canvas.width, Ht = canvas.height, d = canvas.getContext('2d').getImageData(0, 0, Wt, Ht).data;
    let W = Math.round(Wt / (1 + 2 * marge)), H = Math.round(Ht / (1 + 2 * marge)), mx = Math.round((Wt - W) / 2), my = Math.round((Ht - H) / 2);
    const px = (x, y) => { const i = (y * Wt + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    // background: taken LOCALLY in the margin next to each side (a table, a laptop lid or a shadow is rarely uniform
    // over the whole photo), and the card side: colour of the border band a little inside the expected edge
    const d2 = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]);
    const medP = arr => [0, 1, 2].map(c => stats(arr.map(p => p[c])).med);
    const e0 = 2, e1 = Math.max(e0 + 2, Math.floor(Math.min(mx, my) * 0.6));
    const fondCote = k => { const L = k % 2 ? Ht : Wt, out = new Array(L), pas = 4, brut = [];
      for (let t = 0; t < L; t += pas) { const ech = []; for (let q = e0; q < e1; q += 2) { const x = k === 0 || k === 2 ? t : (k === 1 ? Wt - 1 - q : q), y = k === 1 || k === 3 ? t : (k === 2 ? Ht - 1 - q : q); ech.push(px(Math.min(Wt - 1, x), Math.min(Ht - 1, y))); } brut.push(medP(ech)); }
      for (let t = 0; t < L; t++) { const j = Math.min(brut.length - 1, Math.round(t / pas)), a = brut.slice(Math.max(0, j - 3), j + 4); out[t] = medP(a); } return out; };
    const fonds = [0, 1, 2, 3].map(fondCote);
    const fondEch = [], ecartsFond = [];
    for (let k = 0; k < 4; k++) { const L = k % 2 ? Ht : Wt; for (let t = 0; t < L; t += 7) for (let q = e0; q < e1; q += 5) { const x = k === 0 || k === 2 ? t : (k === 1 ? Wt - 1 - q : q), y = k === 1 || k === 3 ? t : (k === 2 ? Ht - 1 - q : q), p = px(Math.min(Wt - 1, x), Math.min(Ht - 1, y)); fondEch.push(p); ecartsFond.push(d2(p, fonds[k][t])); } }
    const fondLocal = (x, y) => { const dk = [y, Wt - 1 - x, Ht - 1 - y, x], k = dk.indexOf(Math.min(...dk)); return fonds[k][k % 2 ? y : x]; };
    const dist = p => d2(p, medP(fondEch));
    const bordEch = []; for (let t = 0.3; t < 0.7; t += 0.02) { const xx = Math.round(mx + W * t), yy = Math.round(my + H * t), e = Math.round(Math.min(W, H) * 0.015);
      bordEch.push(px(xx, my + e), px(xx, my + H - 1 - e), px(mx + e, yy), px(mx + W - 1 - e, yy)); }
    const carteRef = medP(bordEch);
    // threshold from the local background noise, never so high that the card border itself would count as background
    const contraste = stats([0, 1, 2, 3].map(k => d2(carteRef, fonds[k][Math.round((k % 2 ? Ht : Wt) / 2)]))).med;
    const seuil = Math.max(30, Math.min(stats(ecartsFond).p90 * 2, contraste * 0.5));
    const estCarte = (x, y) => { const p = px(x, y), df = d2(p, fondLocal(x, y)), dc = d2(p, carteRef); return df > seuil && (dc < df * 1.15 || dc < contraste * 0.35); };
    // position réelle des quatre bords : médiane sur plusieurs lignes au milieu de chaque côté
    const premier = (t, vertical, dir) => { const L = vertical ? Wt : Ht; for (let k = 0; k < L / 3; k++) { const v = dir > 0 ? k : L - 1 - k; if (vertical ? estCarte(v, t) : estCarte(t, v)) return v; } return null; };
    const med = a => { const b = a.filter(v => v != null).sort((x, y) => x - y); return b[b.length >> 1]; };
    const lignes = f => Array.from({ length: 21 }, (_, i) => f(0.3 + 0.02 * i));
    const xg = med(lignes(t => premier(Math.round(Ht * t), true, 1))), xd = med(lignes(t => premier(Math.round(Ht * t), true, -1)));
    const yh = med(lignes(t => premier(Math.round(Wt * t), false, 1))), yb = med(lignes(t => premier(Math.round(Wt * t), false, -1)));
    if ([xg, xd, yh, yb].some(v => v == null)) return null;
    W = xd - xg + 1; H = yb - yh + 1; mx = xg; my = yh;
    const unit = Math.min(W, H);

    // 1) forme des coins : part de fond dans le triangle du coin, comparée entre les quatre coins
    const s = Math.round(unit * 0.05);
    const coins = [[mx, my, 1, 1], [mx + W - 1, my, -1, 1], [mx + W - 1, my + H - 1, -1, -1], [mx, my + H - 1, 1, -1]].map(([x0, y0, sx, sy]) => {
      let vide = 0, n = 0;
      for (let j = 0; j < s; j++) for (let i = 0; i < s - j; i++) { n++; if (!estCarte(x0 + sx * i, y0 + sy * j)) vide++; }
      return vide / n;
    });
    // 2) bords : écart de la limite carte/fond à la droite attendue (entailles, éclats), hors coins
    const profil = (fixe, deb, fin, vertical, dir) => { // distance du bord théorique au premier pixel de carte, le long du bord
      const out = [];
      for (let t = deb; t < fin; t += 2) {
        let k = -Math.round(unit * 0.012);
        while (k < Math.round(unit * 0.03)) { const x = vertical ? fixe + dir * k : t, y = vertical ? t : fixe + dir * k; if (x >= 0 && y >= 0 && x < Wt && y < Ht && estCarte(x, y)) break; k++; }
        out.push(k);
      }
      return out;
    };
    const ex = Math.round(unit * 0.07);
    const bords = [profil(my, mx + ex, mx + W - ex, false, 1), profil(mx + W - 1, my + ex, my + H - ex, true, -1), profil(my + H - 1, mx + ex, mx + W - ex, false, -1), profil(mx, my + ex, my + H - ex, true, 1)].map(p => {
      // reference = running median along the edge: lens distortion or a slightly bowed card bend the edge slowly,
      // a nick is short (a few samples) and goes inward
      const lim = Math.max(2, unit * 0.004), R = 15, ref = p.map((_, k) => { const f = p.slice(Math.max(0, k - R), k + R + 1).sort((x, y) => x - y); return f[f.length >> 1]; });
      let defauts = 0, run = 0;
      for (let k = 0; k <= p.length; k++) { if (k < p.length && p[k] - ref[k] >= lim) run++; else { if (run >= 3 && run <= 2 * R) defauts += run; run = 0; } }
      return defauts / p.length;
    });
    // 2b) edge wear seen as colour: thin band along each edge, pixels much lighter / paler than the card's own border colour
    const lumP = p => 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2], satP = p => Math.max(...p) - Math.min(...p);
    const refL = lumP(carteRef), refS = satP(carteRef);
    const bandeU = Math.max(2, Math.round(unit * 0.008));
    // reference taken locally, a little deeper at the same place along the edge: glare or a colour gradient of the
    // print affect both depths alike, while wear only lightens the very edge
    const usure = [0, 1, 2, 3].map(k => {
      let n = 0, u = 0;
      const P = (t, q) => { let x, y; if (k === 0) { x = mx + W * t; y = my + q; } else if (k === 1) { x = mx + W - 1 - q; y = my + H * t; } else if (k === 2) { x = mx + W * t; y = my + H - 1 - q; } else { x = mx + q; y = my + H * t; } return px(Math.round(x), Math.round(y)); };
      const qRef = Math.round(unit * 0.018), q0 = Math.max(2, Math.round(unit * 0.0022)); // the first pixels can show the card's own thickness (white core) when the phone is not exactly overhead
      for (let t = 0.08; t < 0.92; t += 0.004) {
        const r = [P(t, qRef), P(t, qRef + 2), P(t + 0.003, qRef), P(t - 0.003, qRef)], rl = r.map(lumP).sort((a, b) => a - b)[1], rs = r.map(satP).sort((a, b) => a - b)[1];
        for (let q = q0; q < q0 + bandeU; q++) { const p = P(t, q); n++; if (rs > 45 ? (lumP(p) > rl + 22 && satP(p) < rs * 0.55) : lumP(p) > rl + 45) u++; }
      }
      return n ? u / n : 0;
    });
    // 3) blanchiment : pixels très clairs et peu colorés dans une fine bande intérieure, par rapport au milieu des bords
    const bande = Math.max(2, Math.round(unit * 0.012));
    const blanc = (x, y) => { const p = px(x, y), mxv = Math.max(...p), mnv = Math.min(...p); return mxv > 200 && mxv - mnv < 30; };
    const partBlanc = (x0, x1, y0, y1) => { x0 = Math.round(x0); x1 = Math.round(x1); y0 = Math.round(y0); y1 = Math.round(y1); let n = 0, b = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { n++; if (blanc(x, y)) b++; } return n ? b / n : 0; };
    const ref = stats([partBlanc(mx + W * 0.4, mx + W * 0.6, my, my + bande), partBlanc(mx + W * 0.4, mx + W * 0.6, my + H - bande, my + H), partBlanc(mx, mx + bande, my + H * 0.4, my + H * 0.6), partBlanc(mx + W - bande, mx + W, my + H * 0.4, my + H * 0.6)].map(v => v)).med;
    const bordureClaire = ref > 0.5;
    const blancCoins = bordureClaire ? [0, 0, 0, 0] : [[mx, my], [mx + W - s, my], [mx + W - s, my + H - s], [mx, my + H - s]].map(([x, y]) => {
      const a = partBlanc(Math.round(x), Math.round(x + s), Math.round(y), Math.round(y + bande)) + partBlanc(Math.round(x), Math.round(x + bande), Math.round(y), Math.round(y + s));
      return Math.max(0, a / 2 - ref);
    });
    // where the card's own border is about the colour of the mat (a dark foil card on a dark mat), the outline cannot be
    // told from the photo: such a corner or side is "not measurable" here (close-ups decide), not a defect
    // share of pixels clearly different from the mat in a patch that is card for sure (just inside the corner / the side)
    const partCarte = (x0, y0, x1, y1) => { let n = 0, c = 0; for (let y = Math.round(Math.min(y0, y1)); y < Math.max(y0, y1); y += 2) for (let x = Math.round(Math.min(x0, x1)); x < Math.max(x0, x1); x += 2) { n++; if (d2(px(x, y), fondLocal(x, y)) > seuil) c++; } return n ? c / n : 1; };
    const a1c = unit * 0.03, a2c = unit * 0.08;
    const cCoins = [[mx, my, 1, 1], [mx + W - 1, my, -1, 1], [mx + W - 1, my + H - 1, -1, -1], [mx, my + H - 1, 1, -1]].map(([x0, y0, sx, sy]) => partCarte(x0 + sx * a1c, y0 + sy * a1c, x0 + sx * a2c, y0 + sy * a2c));
    const cBords = [0, 1, 2, 3].map(k => { const h = k % 2 === 0, e1 = unit * 0.02, e2 = unit * 0.05;
      if (k === 0) return partCarte(mx + W * 0.2, my + e1, mx + W * 0.8, my + e2); if (k === 2) return partCarte(mx + W * 0.2, my + H - e2, mx + W * 0.8, my + H - e1);
      if (k === 3) return partCarte(mx + e1, my + H * 0.2, mx + e2, my + H * 0.8); return partCarte(mx + W - e2, my + H * 0.2, mx + W - e1, my + H * 0.8); });
    const lisible = v => v >= 0.85;
    for (let i = 0; i < 4; i++) if (!lisible(cCoins[i])) { coins[i] = null; blancCoins[i] = 0; }
    for (let k = 0; k < 4; k++) if (!lisible(cBords[k])) { bords[k] = null; usure[k] = 0; }
    return { coins, bords, usure, blancCoins, bordureClaire, ref, carteRef, refS, contraste, seuil, contrastes: { coins: cCoins.map(v => +v.toFixed(2)), bords: cBords.map(v => +v.toFixed(2)) }, peuContraste: cCoins.filter(v => !lisible(v)).length + cBords.filter(v => !lisible(v)).length, rect: { mx, my, W, H, Wt, Ht } };
  }

  /* Gros plan d'un coin : retrouve son échelle en le comparant au même coin sur l'image d'ensemble, puis le redresse.
     base : image assemblée ; rect : la carte dans cette image ; cv : { canvas, pt, v:{a,b} (x = a·y + b), h:{a,b} (y = a·x + b) } ;
     i : 0 haut-gauche, 1 haut-droite, 2 bas-droite, 3 bas-gauche. */
  const SX = [1, -1, -1, 1], SY = [1, 1, -1, -1];
  function zoomCoin(base, rect, cv, i, N = 480) {
    const unit = Math.min(rect.w, rect.h), sx = SX[i], sy = SY[i];
    const O = [rect.x + (sx > 0 ? 0 : rect.w - 1), rect.y + (sy > 0 ? 0 : rect.h - 1)];
    const bw = base.width, bh = base.height, bd = base.getContext('2d').getImageData(0, 0, bw, bh).data;
    const zw = cv.canvas.width, zh = cv.canvas.height, zd = cv.canvas.getContext('2d').getImageData(0, 0, zw, zh).data;
    const bil = (d, w, h, x, y, ch) => { if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return null; const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, p = (y0 * w + x0) * 4 + ch;
      return (d[p] * (1 - fx) + d[p + 4] * fx) * (1 - fy) + (d[p + w * 4] * (1 - fx) + d[p + w * 4 + 4] * fx) * fy; };
    const lumA = (d, w, h, x, y) => { const r = bil(d, w, h, x, y, 0); if (r == null) return null; return 0.299 * r + 0.587 * bil(d, w, h, x, y, 1) + 0.114 * bil(d, w, h, x, y, 2); };
    const u0 = [sx, cv.h.a * sx], v0 = [cv.v.a * sy, sy], nu = Math.hypot(...u0), nv = Math.hypot(...v0), u = [u0[0] / nu, u0[1] / nu], v = [v0[0] / nv, v0[1] / nv];
    const Z = (ix, iy, sg) => [cv.pt[0] + sg * (ix * u[0] + iy * v[0]), cv.pt[1] + sg * (ix * u[1] + iy * v[1])];
    // échelle : corrélation entre l'image d'ensemble et le gros plan, pour une série d'agrandissements
    const p = unit * 0.16, G = 36, ref = [], pos = [];
    for (let a = 0; a < G; a++) for (let b = 0; b < G; b++) {
      const ix = p * (0.04 + 0.96 * a / (G - 1)), iy = p * (0.04 + 0.96 * b / (G - 1)), r = lumA(bd, bw, bh, O[0] + sx * ix, O[1] + sy * iy);
      if (r != null) { ref.push(r); pos.push([ix, iy]); }
    }
    const ncc = sg => {
      let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
      for (let k = 0; k < ref.length; k++) { const [px, py] = Z(pos[k][0], pos[k][1], sg), z = lumA(zd, zw, zh, px, py); if (z == null) continue; const a = ref[k]; n++; sa += a; sb += z; saa += a * a; sbb += z * z; sab += a * z; }
      if (n < ref.length * 0.6) return -1;
      const va = saa - sa * sa / n, vb = sbb - sb * sb / n; return va > 1 && vb > 1 ? (sab - sa * sb / n) / Math.sqrt(va * vb) : -1;
    };
    let best = { sg: null, c: -1 };
    for (let k = 0; k <= 48; k++) { const sg = 0.7 * Math.pow(6.5, k / 48), c = ncc(sg); if (c > best.c) best = { sg, c }; }
    if (best.sg) for (let k = -6; k <= 6; k++) { const sg = best.sg * (1 + k * 0.006), c = ncc(sg); if (c > best.c) best = { sg, c }; }
    const sigma = best.c >= 0.35 ? best.sg : null;
    // image redressée : de 3,5 % de carte à l'extérieur à 14,5 % à l'intérieur, coin du côté où il est sur la carte
    const Lr = unit * 0.18, ext = unit * 0.035, out = document.createElement('canvas'); out.width = out.height = N;
    const oc = out.getContext('2d'), od = oc.createImageData(N, N);
    for (let oy = 0; oy < N; oy++) for (let ox = 0; ox < N; ox++) {
      const ix = (sx > 0 ? ox : N - 1 - ox) / N * Lr - ext, iy = (sy > 0 ? oy : N - 1 - oy) / N * Lr - ext, o = (oy * N + ox) * 4;
      let src, w, h, X, Y;
      if (sigma) { [X, Y] = Z(ix, iy, sigma); src = zd; w = zw; h = zh; } else { X = O[0] + sx * ix; Y = O[1] + sy * iy; src = bd; w = bw; h = bh; }
      for (let ch = 0; ch < 3; ch++) { const val = bil(src, w, h, X, Y, ch); od.data[o + ch] = val == null ? 0 : val; }
      od.data[o + 3] = 255;
    }
    oc.putImageData(od, 0, 0);
    // mesures : part de fond dans le triangle du coin (5 % de la largeur), blanchiment le long des deux bords
    const ppu = N / Lr, c0 = Math.round(ext * ppu), px = (ix, iy) => { ix = Math.max(0, Math.min(N - 1, ix)); iy = Math.max(0, Math.min(N - 1, iy)); const ox = sx > 0 ? ix : N - 1 - ix, oy = sy > 0 ? iy : N - 1 - iy, j = (oy * N + ox) * 4; return [od.data[j], od.data[j + 1], od.data[j + 2]]; };
    const fondE = []; for (let a = 0; a < N; a += 6) for (let b = 0; b < c0 - Math.round(unit * 0.01 * ppu); b += 6) { fondE.push(px(a, b), px(b, a)); }
    const fond = [0, 1, 2].map(c => stats(fondE.map(q => q[c])).med), dist = q => Math.abs(q[0] - fond[0]) + Math.abs(q[1] - fond[1]) + Math.abs(q[2] - fond[2]);
    // border colour of this card, sampled inside both edges away from the corner
    const bordE = []; for (let a = Math.round(c0 + unit * 0.08 * ppu); a < N - 4; a += 5) for (let b = Math.round(c0 + unit * 0.012 * ppu); b < c0 + unit * 0.022 * ppu; b += 3) bordE.push(px(a, b), px(b, a));
    const cref = [0, 1, 2].map(c => stats(bordE.map(q => q[c])).med), d2 = (q, r) => Math.abs(q[0] - r[0]) + Math.abs(q[1] - r[1]) + Math.abs(q[2] - r[2]);
    const seuil = Math.max(30, stats(fondE.map(dist)).p90 * 2), carte = (a, b) => { const q = px(a, b); return dist(q) > seuil && d2(q, cref) < dist(q) * 1.15; };
    // position réelle des deux bords, loin du coin (médiane), pour ne pas dépendre d'un décalage de quelques pixels
    const premier = (fixe, col) => { for (let k = 0; k < N; k++) if (col ? carte(fixe, k) : carte(k, fixe)) return k; return null; };
    const med = a => { const b = a.filter(v => v != null).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };
    const loin = Array.from({ length: 15 }, (_, j) => c0 + Math.round((0.07 + 0.005 * j) * unit * ppu));
    const xe = med(loin.map(y => premier(y, false))) ?? c0, ye = med(loin.map(x => premier(x, true))) ?? c0;
    const s = Math.round(unit * 0.05 * ppu); let vide = 0, n = 0;
    for (let b = 0; b < s; b += 2) for (let a = 0; a < s - b; a += 2) { n++; if (!carte(xe + a, ye + b)) vide++; }
    // whitening: pixels of the corner band much lighter / paler than this card's border colour
    const L = q => 0.299 * q[0] + 0.587 * q[1] + 0.114 * q[2], Sa = q => Math.max(...q) - Math.min(...q), rL = L(cref), rS = Sa(cref);
    const blanc = q => carteVisible(q) && (rS > 45 ? (L(q) > rL + 22 && Sa(q) < rS * 0.55) : L(q) > rL + 45);
    const carteVisible = q => dist(q) > seuil;
    const bande = Math.max(2, Math.round(unit * 0.012 * ppu)); let bl = 0, nb = 0;
    for (let a = 0; a < s; a += 2) for (let b = 0; b < bande; b += 2) { nb += 2; if (blanc(px(xe + a, ye + b))) bl++; if (blanc(px(xe + b, ye + a))) bl++; }
    return { canvas: out, sigma: sigma && +sigma.toFixed(3), correlation: +best.c.toFixed(2), vide: n ? vide / n : null, blanc: nb ? bl / nb : 0 };
  }


  /* Close-up of one edge (middle part). cv: { canvas, line: { a, b } } with, for a horizontal edge (k = 0 top, 2 bottom)
     y = a·x + b, for a vertical edge (k = 1 right, 3 left) x = a·y + b; the card lies inward (down for the top edge…).
     Returns a straightened strip for display, nicks and wear measured at close range. */
  function zoomBord(cv, k) {
    const c = cv.canvas, w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data, horiz = k === 0 || k === 2;
    const m = cv.m || Math.min(w, h), L = horiz ? w : h, inw = (k === 0 || k === 3) ? 1 : -1; // inward direction along the normal (cv.m: replay on a saved strip)
    const bil = (x, y, ch) => { if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return null; const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, p = (y0 * w + x0) * 4 + ch; return (d[p] * (1 - fx) + d[p + 4] * fx) * (1 - fy) + (d[p + w * 4] * (1 - fx) + d[p + w * 4 + 4] * fx) * fy; };
    const pt = (t, q) => horiz ? [t, cv.line.a * t + cv.line.b + inw * q] : [cv.line.a * t + cv.line.b + inw * q, t]; // t along the edge, q depth inward (negative = outside)
    const px = (t, q) => { const [x, y] = pt(t, q); const r = bil(x, y, 0); return r == null ? null : [r, bil(x, y, 1), bil(x, y, 2)]; };
    const ext = m * 0.08, dep = m * 0.3, N = 640, M = Math.round(N * (ext + dep) / (L * 0.8)), t0 = L * 0.1, t1 = L * 0.9;
    // straightened strip (edge horizontal, card below), for the summary screen
    const out = document.createElement('canvas'); out.width = N; out.height = Math.max(40, M); const oc = out.getContext('2d'), od = oc.createImageData(out.width, out.height);
    for (let j = 0; j < out.height; j++) for (let i = 0; i < N; i++) { const q = -ext + (j / out.height) * (ext + dep), t = t0 + (i / N) * (t1 - t0), v = px(t, q), o = (j * N + i) * 4; if (v) { od.data[o] = v[0]; od.data[o + 1] = v[1]; od.data[o + 2] = v[2]; } od.data[o + 3] = 255; }
    oc.putImageData(od, 0, 0);
    // background and border colour references
    const fondE = [], bordE = []; for (let t = t0; t < t1; t += (t1 - t0) / 60) { const a = px(t, -m * 0.025), b = px(t, m * 0.02); if (a) fondE.push(a); if (b) bordE.push(b); }
    if (fondE.length < 10 || bordE.length < 10) return { canvas: out, ok: false };
    const medv = arr => [0, 1, 2].map(ch => { const s = arr.map(p => p[ch]).sort((x, y) => x - y); return s[s.length >> 1]; });
    const fond = medv(fondE), cref = medv(bordE), dd = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]);
    const seuil = Math.max(30, dd(fond, cref) * 0.35), carte = p => p && dd(p, fond) > seuil && dd(p, cref) < dd(p, fond) * 1.15;
    // edge position along the strip, then nicks against a running median
    const prof = []; for (let i = 0; i < 300; i++) { const t = t0 + (i / 300) * (t1 - t0); let q = -m * 0.03; while (q < m * 0.03 && !carte(px(t, q))) q += 0.5; prof.push(q); }
    const R = 15, lim = Math.max(2, m * 0.004); let entailles = 0, run = 0;
    const ref = prof.map((_, i) => { const f = prof.slice(Math.max(0, i - R), i + R + 1).sort((x, y) => x - y); return f[f.length >> 1]; });
    for (let i = 0; i <= prof.length; i++) { if (i < prof.length && prof[i] - ref[i] >= lim) run++; else { if (run >= 3 && run <= 2 * R) entailles += run; run = 0; } }
    // wear: very edge lighter / paler than the border a little deeper at the same place
    const lumP = p => 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2], satP = p => Math.max(...p) - Math.min(...p);
    let n = 0, u = 0; const q0 = Math.max(2, m * 0.003), qb = Math.max(3, m * 0.012), qr = m * 0.025;
    for (let i = 0; i < 300; i++) { const t = t0 + (i / 300) * (t1 - t0), e = ref[i], r = [px(t, e + qr), px(t, e + qr + 3)].filter(Boolean); if (!r.length) continue;
      const rl = Math.min(...r.map(lumP)), rs = Math.min(...r.map(satP));
      for (let q = e + q0; q < e + q0 + qb; q += 1) { const p = px(t, q); if (!p) continue; n++; if (rs > 45 ? (lumP(p) > rl + 22 && satP(p) < rs * 0.55) : lumP(p) > rl + 45) u++; } }
    // tears: a thin dark line that starts at the very edge and runs into the printed border (a cut through the card).
    // Scanned pixel by pixel (a tear is only 2-4 px wide), each pixel compared with the same depth a little further along
    // the edge, so printed text or patterns that do not touch the edge are not taken for a tear.
    const dechirures = [], rejets = [], T = Math.round(t1 - t0), QT = Math.round(Math.max(18, m * 0.07)), rgb = new Float32Array(T * QT * 3).fill(-1);
    for (let i = 0; i < T; i++) { const t = t0 + i, e = ref[Math.min(299, Math.floor(i / T * 300))]; for (let q = 0; q < QT; q++) { const p = px(t, e + 1 + q); if (p) rgb.set(p.slice(0, 3), (i * QT + q) * 3); } }
    const coul = s0 => rgb[s0 * 3] < 0 ? null : [rgb[s0 * 3], rgb[s0 * 3 + 1], rgb[s0 * 3 + 2]];
    // plain printed border? (full-art cards have the picture up to the edge, where a stroke means nothing)
    const ech = []; for (let i = 0; i < T; i += 7) for (let q = 0; q < QT; q += 3) { const c = coul(i * QT + q); if (c) ech.push(c); }
    const cBande = ech.length ? medv(ech) : null, uni = ech.length ? ech.filter(c => dd(c, cBande) < 70).length / ech.length : 0;
    // each pixel against the same depth a little further along the edge: a crack (dark cut or white paper core) stands out
    const W2 = 18, marque = new Uint8Array(T * QT);
    for (let q = 0; q < QT; q++) for (let i = 0; i < T; i++) { const c = coul(i * QT + q); if (!c) continue;
      const vs = []; for (let j = i - 60; j <= i + 60; j += 4) if (j >= 0 && j < T && Math.abs(j - i) >= 20) { const u = coul(j * QT + q); if (u) vs.push(u); }
      if (vs.length < 6) continue; const md = medv(vs); if (dd(c, md) > 75) marque[i * QT + q] = 1; }
    const vu = new Uint8Array(T * QT), pile = [];
    for (let i = 0; i < T; i++) for (let q = 0; q < 4; q++) { const s0 = i * QT + q; if (!marque[s0] || vu[s0]) continue;
      let qmax = 0, imin = i, imax = i, nb = 0; pile.push(s0); vu[s0] = 1;
      while (pile.length) { const s1 = pile.pop(), ii = (s1 / QT) | 0, qq = s1 % QT; nb++; qmax = Math.max(qmax, qq); imin = Math.min(imin, ii); imax = Math.max(imax, ii);
        for (let di = -1; di <= 1; di++) for (let dq = -1; dq <= 1; dq++) { const i2 = ii + di, q2 = qq + dq; if (i2 < 0 || i2 >= T || q2 < 0 || q2 >= QT) continue; const s2 = i2 * QT + q2; if (marque[s2] && !vu[s2]) { vu[s2] = 1; pile.push(s2); } } }
      const prof2 = qmax + 1, larg = imax - imin + 1; if (prof2 < QT * 0.6) continue;
      // same border colour on both sides: a crack runs through one printed area; a change of colour is the design reaching the edge
      const cote = (j0, j1) => { const v = []; for (let j = Math.max(0, j0); j < Math.min(T, j1); j += 3) for (let q = Math.round(QT * 0.12); q < QT * 0.35; q += 2) { const c = coul(j * QT + q); if (c) v.push(c); } return v.length >= 20 ? medv(v) : null; };
      const cG = cote(imin - 100, imin - 15), cD = cote(imax + 15, imax + 100), memeFond = cG && cD && dd(cG, cD) <= 120;
      const d = { pos: +((imin + imax) / 2 / T).toFixed(3), profondeur: +(prof2 / m).toFixed(3), largeur: larg, n: nb, uni: +uni.toFixed(2), cotes: cG && cD ? Math.round(dd(cG, cD)) : null };
      (larg <= prof2 * 2.5 && nb <= larg * prof2 * 0.75 && d.pos >= 0.06 && d.pos <= 0.94 && memeFond ? dechirures : rejets).push(d); }
    return { rejets, uni, canvas: out, ok: true, entailles: entailles / prof.length, usure: n ? u / n : 0, dechirures };
  }

  const vers = (x, bar) => { for (const [lim, n] of bar) if (x <= lim) return n; return bar[bar.length - 1][1] - 1; };
  /* faces: [{ canvas, marge, coinsZoom, surfaceMesure }]. Returns sub-grades and, for each, the reasons (for the summary screen). */
  function estimer(faces) {
    const A = faces.map((f, fi) => {
      const a = analyser(f.canvas, f.marge); if (!a) return null; a.fi = fi;
      // close-ups replace the overview measure for each corner whose scale was found reliably
      const z = f.coinsZoom || []; a.zoom = [false, false, false, false];
      for (let i = 0; i < 4; i++) { const c = z[i]; if (c && c.sigma && c.vide != null && c.correlation >= 0.7) { a.coins[i] = c.vide; a.blancCoins[i] = c.blanc; a.zoom[i] = true; } }
      // edge close-ups, when taken, replace the overview measure of that edge
      a.zoomB = [false, false, false, false]; a.dech = [[], [], [], []]; a.uni = [null, null, null, null];
      a.motif = [false, false, false, false];
      for (let k = 0; k < 4; k++) { const b = (f.bordsZoom || [])[k]; if (b && b.ok) { a.bords[k] = b.entailles; a.usure[k] = b.usure; a.zoomB[k] = true; a.dech[k] = b.dechirures || []; a.uni[k] = b.uni;
        // picture or pattern reaching the edge (full-art, Prizm, Phoenix…): a lighter band there is printed, not whitening;
        // with a very mixed edge even the nicks are unreliable. Left to the AI check (Wembanyama Phoenix, 9 Dec 2026).
        if (b.uni != null && b.uni < 0.6) { a.usure[k] = 0; a.motif[k] = true; if (b.uni < 0.3) a.bords[k] = 0; } } }
      // background too close to the card colour on this side: overview measures are left out, only close-ups count
      a.fondFaible = !!f.fondFaible;
      if (a.fondFaible) { for (let i = 0; i < 4; i++) if (!a.zoom[i]) { a.coins[i] = null; a.blancCoins[i] = 0; } for (let k = 0; k < 4; k++) if (!a.zoomB[k]) { a.bords[k] = null; a.usure[k] = 0; } }
      return a;
    }).filter(Boolean);
    if (!A.length) return null;
    const raisons = { coins: [], bords: [], surface: [] }, NOMS = ['top left', 'top right', 'bottom right', 'bottom left'], FACES = ['front', 'back'];
    // corners: the 8 corners share the same die-cut shape, so each is compared with the MEDIAN corner (not the sharpest one,
    // which would turn measurement noise into damage), plus whitening against the card's own border colour
    const nZoom = A.reduce((t, a) => t + a.zoom.filter(Boolean).length, 0), garde = (a, i) => a.coins[i] != null && (nZoom < 2 || a.zoom[i]);
    // corners only seen in the overview are unreliable once close-ups exist (dark card edge against the mat): not graded, to redo
    const sansGP = nZoom >= 2 ? A.flatMap(a => a.coins.map((v, i) => v != null && !a.zoom[i] ? { a, i } : null).filter(Boolean)) : [];
    const toutes = A.flatMap(a => a.coins.filter((v, i) => garde(a, i))), medC = toutes.slice().sort((x, y) => x - y)[toutes.length >> 1];
    const ecarts = A.flatMap((a, f) => a.coins.map((v, i) => ({ f, i, e: garde(a, i) ? Math.max(0, v - medC - 0.04) + a.blancCoins[i] * 1.2 : 0 })));
    const tri = ecarts.slice().sort((x, y) => y.e - x.e), pireCoin = tri[0].e, nbAbimes = ecarts.filter(c => c.e > 0.06).length;
    let coins = toutes.length >= 2 ? vers(pireCoin, [[0.02, 10], [0.05, 9.5], [0.09, 9], [0.14, 8.5], [0.2, 8], [0.28, 7], [0.38, 6], [0.5, 5]]) : null;
    if (nbAbimes >= 3) coins = Math.min(coins, 8);
    for (const c of tri.filter(c => c.e > 0.05).slice(0, 3)) raisons.coins.push(`${FACES[A[c.f].fi]} ${NOMS[c.i]}: ${A[c.f].blancCoins[c.i] > 0.03 ? 'whitening' : 'soft or rounded tip'}`);
    if (sansGP.length) { raisons.coins.push(`Not measured (no usable close-up): ${sansGP.map(c => FACES[c.a.fi] + ' ' + NOMS[c.i]).join(', ')}. Scan these corners again for a full grade.`); if (coins != null && sansGP.length >= 3) coins = Math.min(coins, 9.5); }
    if (coins == null) raisons.coins.push('Not graded: the corners could not be told apart from the background.');
    else if (!raisons.coins.length) raisons.coins.push('All corners look sharp and even.');
    const fondF = A.filter(a => a.fondFaible).map(a => FACES[a.fi]);
    if (A.some(a => a.peuContraste >= 2)) raisons.coins.push('Some corners or edges have about the colour of the mat and could not be judged from the overview. For a dark card, scan it on a light sheet (white paper) to grade all of them.');
    if (fondF.length) raisons.coins.push(`${fondF.join(' and ')}: background too close to the card colour, only the close-ups were used.`);
    const nonMesures = A.flatMap(a => a.zoom.map((z, i) => z ? null : `${FACES[a.fi]} ${NOMS[i]}`)).filter(Boolean);
    if (nZoom >= 4 && nonMesures.length) raisons.coins.push(`Not measured (close-up unusable, which can mean the corner is too damaged to match the usual shape): ${nonMesures.join(', ')}.`);
    // edges: notches in the outline + wear (lighter/paler than the border colour) along the edge
    const COTES = ['top', 'right', 'bottom', 'left'];
    const parBord = A.flatMap((a, f) => a.bords.map((v, k) => v == null ? null : ({ f, k, e: v + 2 * a.usure[k] }))).filter(Boolean);
    const triB = parBord.slice().sort((x, y) => y.e - x.e), pireBord = triB.length ? triB[0].e : 0;
    let bords = triB.length < 2 ? null : vers(pireBord, [[0.02, 10], [0.04, 9.5], [0.07, 9], [0.1, 8.5], [0.14, 8], [0.2, 7], [0.28, 6], [0.38, 5]]);
    // a tear (cut running from the edge into the card) is major damage: edges 2, which keeps the overall grade at 3 or less
    // only on faces with a plain printed border all round: on a full-art face the picture reaches the edge and its strokes mean nothing
    const bordee = a => { const u = a.uni.filter(x => x != null).sort((x, y) => x - y); return u.length >= 2 && u[(u.length - 1) >> 1] >= 0.6; };
    const tous = A.flatMap((a, f) => bordee(a) ? a.dech.flatMap((l, k) => l.map(t => ({ f, k, ...t }))) : []);
    // a tear or crease goes through the card: it must also show on the other side (same edge seen from behind: left <-> right,
    // and along the top/bottom edges the position is mirrored). Seen on one side only while the other side's edge was
    // photographed close up and looks clean = most likely a printed shape near the edge (Obi Toppin, 9 Dec 2026): "check", no cap.
    const { dechs, douteuses } = confirmerDechirures(tous, A, bordee);
    if (dechs.length) { bords = Math.min(bords ?? 2, 2); dechs.sort((a, b) => b.profondeur - a.profondeur); for (const t of dechs.slice(0, 4).reverse()) raisons.bords.unshift(`${FACES[A[t.f].fi]} ${COTES[t.k]} edge: crease or tear running into the card`); }
    if (douteuses.length && bords != null) bords = Math.min(bords, 7);
    for (const t of douteuses.slice(0, 2)) raisons.bords.push(`${FACES[A[t.f].fi]} ${COTES[t.k]} edge: possible nick running in, not seen on the other side (check by eye)`);
    for (const b of triB.filter(b => b.e > 0.04).slice(0, 3)) raisons.bords.push(`${FACES[A[b.f].fi]} ${COTES[b.k]} edge: ${A[b.f].usure[b.k] * 2 > A[b.f].bords[b.k] ? 'whitening / wear' : 'small nicks'}`);
    const motifs = A.flatMap(a => a.motif ? a.motif.map((v, k) => v ? FACES[a.fi] + ' ' + COTES[k] : null).filter(Boolean) : []);
    if (motifs.length && bords != null) bords = Math.min(bords, 9); // not fully measured: at most 9 until the visual check
    if (motifs.length) raisons.bords.push(`Picture reaching the edge (${motifs.join(', ')}): whitening there is left to the visual check.`);
    if (bords == null) raisons.bords.push('Not graded: the edges could not be told apart from the background.');
    else if (!raisons.bords.length) raisons.bords.push('Clean edges, no visible wear.');
    // surface: line-shaped marks on the lamp map (beta)
    let surface = null;
    const surf = faces.map(f => f.surfaceMesure).filter(Boolean);
    if (surf.length) {
      const pire = Math.max(...surf.map(m => m.longueurTotale));
      surface = vers(pire, [[0.4, 9.5], [0.8, 9], [1.2, 8.5], [1.7, 8], [2.3, 7], [3, 6]]);
      raisons.surface.push(pire <= 0.4 ? 'No line-shaped marks under the lamp.' : `Line-shaped marks under the lamp (total length ${Math.round(pire * 100)} % of the card height).`);
    }
    // cracks running in from the edge are creases or tears through the card: they also limit the surface grade,
    // even when the surface map could not be made (a crumpled card often cannot be aligned)
    if (dechs.length) { surface = Math.min(surface ?? 10, dechs.length >= 3 ? 3 : 5); raisons.surface.unshift(`${dechs.length} crease${dechs.length > 1 ? 's' : ''} or tear${dechs.length > 1 ? 's' : ''} running into the card from the edges.`); }
    // defects with their place on each face image (fractions of the image), for the circled pictures
    const defauts = [];
    for (const c of tri.filter(c => c.e > 0.05).slice(0, 6)) { const a = A[c.f], r = a.rect, x = r.mx + (c.i === 1 || c.i === 2 ? r.W : 0), y = r.my + (c.i >= 2 ? r.H : 0);
      defauts.push({ face: a.fi, type: 'corner', i: c.i, x: x / r.Wt, y: y / r.Ht, r: 0.07, grave: c.e > 0.14, texte: `${FACES[a.fi]} ${NOMS[c.i]} corner: ${a.blancCoins[c.i] > 0.03 ? 'whitening' : 'soft or rounded tip'}` }); }
    for (const b of triB.filter(b => b.e > 0.04).slice(0, 6)) { const a = A[b.f], r = a.rect, k = b.k, x = r.mx + (k === 1 ? r.W : k === 3 ? 0 : r.W / 2), y = r.my + (k === 0 ? 0 : k === 2 ? r.H : r.H / 2);
      defauts.push({ face: a.fi, type: 'edge', k, horiz: k % 2 === 0, x: x / r.Wt, y: y / r.Ht, grave: b.e > 0.1, texte: `${FACES[a.fi]} ${COTES[k]} edge: ${a.usure[k] * 2 > a.bords[k] ? 'whitening / wear' : 'small nicks'}` }); }
    for (const t of douteuses.slice(0, 2)) { const a = A[t.f], r = a.rect, k = t.k, u = 0.1 + 0.8 * t.pos, x = r.mx + (k === 1 ? r.W : k === 3 ? 0 : u * r.W), y = r.my + (k === 0 ? 0 : k === 2 ? r.H : u * r.H);
      defauts.push({ face: a.fi, type: 'edge', k, horiz: k % 2 === 0, x: x / r.Wt, y: y / r.Ht, r: 0.05, grave: false, texte: `${FACES[a.fi]} ${COTES[k]} edge: possible nick, not seen on the other side (check)` }); }
    for (const t of dechs.slice(0, 4)) { const a = A[t.f], r = a.rect, k = t.k, u = 0.1 + 0.8 * t.pos, x = r.mx + (k === 1 ? r.W : k === 3 ? 0 : u * r.W), y = r.my + (k === 0 ? 0 : k === 2 ? r.H : u * r.H);
      defauts.push({ face: a.fi, type: 'edge', k, horiz: k % 2 === 0, x: x / r.Wt, y: y / r.Ht, r: 0.05, grave: true, texte: `${FACES[a.fi]} ${COTES[k]} edge: crease or tear running into the card` }); }
    faces.forEach((f, fi) => { for (const l of ((f.surfaceMesure && f.surfaceMesure.lignes) || []).filter(l => l.long >= 0.06).sort((x, y) => y.long - x.long).slice(0, 4)) defauts.push({ face: fi, type: 'surface', x: l.x, y: l.y, r: Math.min(0.1, Math.max(0.04, l.long * 0.4)), grave: l.long >= 0.08, texte: `${FACES[fi]} surface: line-shaped mark (${Math.round(l.long * 100)} % of the card height)` }); });
    lierFaces(defauts, FACES);
    return { coins, bords, surface, raisons, defauts, rects: A.map(a => ({ face: a.fi, ...a.rect })), details: { pireCoin: +pireCoin.toFixed(3), pireBord: +pireBord.toFixed(3), coinsParFace: A.map(a => a.coins.map(v => v == null ? null : +v.toFixed(3))), blancCoins: A.map(a => a.blancCoins.map(v => +v.toFixed(3))), usure: A.map(a => a.usure.map(v => +v.toFixed(3))), bords: A.map(a => a.bords.map(v => v == null ? null : +v.toFixed(3))), grosPlans: A.map(a => a.zoom), grosPlansBords: A.map(a => a.zoomB), dechirures: dechs, dechiruresDouteuses: douteuses } };
  }
  /* One knock is often seen on both sides. The card is turned over like a page, so a spot at x on the front is at 1 - x on the back (same height).
     - marks on the same face right next to a tear are the folds around it: they become part of that defect;
     - a serious edge or corner defect is looked for at the same place on the other side: found = the two are linked,
       not found = it is added there (seen from the other side), so the report shows the damage on both faces. */
  /* tears found on the edge close-ups, split into confirmed (seen on both sides, or the other side could not be checked)
     and doubtful (the other side's matching edge was checked close up and is clean). */
  function confirmerDechirures(tous, A, bordee) {
    const dechs = [], douteuses = [];
    for (const t of tous) {
      const o = A.find(a => a.fi !== A[t.f].fi), kk = t.k === 1 ? 3 : t.k === 3 ? 1 : t.k, p = t.k === 0 || t.k === 2 ? 1 - t.pos : t.pos;
      const verifiable = o && o.zoomB[kk] && bordee(o);
      if (!verifiable || o.dech[kk].some(u => Math.abs(u.pos - p) < 0.12)) dechs.push(t); else douteuses.push(t);
    }
    return { dechs, douteuses };
  }
  function lierFaces(D, FACES) {
    const miroir = t => t.replace(/\b(left|right)\b/g, m => m === 'left' ? 'right' : 'left');
    const pres = (a, b, r) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.4) <= r;
    for (const a of D) if (a.type === 'surface' && !a.fusion) for (const b of D) if (b !== a && b.type === 'surface' && b.face === a.face && !b.fusion && pres(a, b, 0.04)) b.fusion = true; // the same mark found twice
    const graves = D.filter(d => (d.type === 'edge' || d.type === 'corner') && d.grave);
    for (const g of graves) {
      if (/tear|crease/.test(g.texte)) for (const m of D.filter(d => d.type === 'surface' && d.face === g.face && !d.fusion && pres(d, g, 0.2))) { m.fusion = true; g.plis = (g.plis || 0) + 1; }
    }
    for (const g of graves) {
      if (g.lien) continue;
      const autre = 1 - g.face, cible = { x: 1 - g.x, y: g.y };
      const dech = /tear|crease/.test(g.texte), L = D.filter(d => d.face === autre && !d.fusion && !d.lien && pres(d, cible, dech ? 0.24 : 0.12) && (d.type !== 'surface' || dech));
      if (L.length) {
        const princ = L.find(d => d.type === g.type) || L[0];
        g.lien = princ; princ.lien = g; princ.grave = true;
        for (const m of L) if (m !== princ && m.type === 'surface') { m.fusion = true; princ.plis = (princ.plis || 0) + 1; }
        if (princ.type === 'surface') { princ.type = g.type; princ.x = cible.x; princ.y = cible.y; princ.k = g.k === 1 ? 3 : g.k === 3 ? 1 : g.k; princ.texte = `${FACES[autre]} ${miroir(g.texte.replace(/^\w+ /, ''))}, seen on both sides`; }
        else princ.texte += ', seen on both sides';
        g.texte += ', seen on both sides';
      } else if (dech) {
        const n = { ...g, face: autre, x: cible.x, y: cible.y, deduit: true, plis: 0, texte: `${FACES[autre]} ${miroir(g.texte.replace(/^\w+ /, ''))}: same place as on the ${FACES[g.face]}, check this side` };
        if (g.type === 'edge' && g.k != null) n.k = g.k === 1 ? 3 : g.k === 3 ? 1 : g.k;
        if (g.type === 'corner' && g.i != null) n.i = [1, 0, 3, 2][g.i];
        g.lien = n; n.lien = g; D.push(n);
      }
    }
    for (const d of D) if (d.plis) d.texte += ` (with ${d.plis} fold${d.plis > 1 ? 's' : ''} around it)`;
    for (let i = D.length - 1; i >= 0; i--) if (D[i].fusion) D.splice(i, 1);
    for (const d of D) if (d.lien) { d.lie = true; delete d.lien; }
  }
  window.Grading = { analyser, estimer, zoomCoin, zoomBord, confirmerDechirures };
})();
