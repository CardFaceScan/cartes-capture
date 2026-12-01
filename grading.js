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
    // couleur du fond (bande extérieure) et seuil carte/fond
    const fondEch = []; for (let x = 2; x < Wt - 2; x += 5) { fondEch.push(px(x, 2), px(x, Ht - 3)); } for (let y = 2; y < Ht - 2; y += 5) { fondEch.push(px(2, y), px(Wt - 3, y)); }
    const fond = [0, 1, 2].map(c => stats(fondEch.map(p => p[c])).med);
    const dist = p => Math.abs(p[0] - fond[0]) + Math.abs(p[1] - fond[1]) + Math.abs(p[2] - fond[2]);
    const bruitFond = stats(fondEch.map(dist)).p90, seuil = Math.max(45, bruitFond * 2.5);
    const estCarte = (x, y) => dist(px(x, y)) > seuil;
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
      const st = stats(p), defauts = p.filter(v => v - st.med >= Math.max(2, unit * 0.004)).length;
      return defauts / p.length;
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
    return { coins, bords, blancCoins, bordureClaire, ref };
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
    const seuil = Math.max(45, stats(fondE.map(dist)).p90 * 2.5), carte = (a, b) => dist(px(a, b)) > seuil;
    // position réelle des deux bords, loin du coin (médiane), pour ne pas dépendre d'un décalage de quelques pixels
    const premier = (fixe, col) => { for (let k = 0; k < N; k++) if (col ? carte(fixe, k) : carte(k, fixe)) return k; return null; };
    const med = a => { const b = a.filter(v => v != null).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };
    const loin = Array.from({ length: 15 }, (_, j) => c0 + Math.round((0.07 + 0.005 * j) * unit * ppu));
    const xe = med(loin.map(y => premier(y, false))) ?? c0, ye = med(loin.map(x => premier(x, true))) ?? c0;
    const s = Math.round(unit * 0.05 * ppu); let vide = 0, n = 0;
    for (let b = 0; b < s; b += 2) for (let a = 0; a < s - b; a += 2) { n++; if (!carte(xe + a, ye + b)) vide++; }
    const bande = Math.max(2, Math.round(unit * 0.012 * ppu)); let bl = 0, nb = 0;
    const blanc = q => Math.max(...q) > 200 && Math.max(...q) - Math.min(...q) < 30;
    for (let a = 0; a < s; a += 2) for (let b = 0; b < bande; b += 2) { nb += 2; if (blanc(px(xe + a, ye + b))) bl++; if (blanc(px(xe + b, ye + a))) bl++; }
    return { canvas: out, sigma: sigma && +sigma.toFixed(3), correlation: +best.c.toFixed(2), vide: n ? vide / n : null, blanc: nb ? bl / nb : 0 };
  }

  const vers = (x, bar) => { for (const [lim, n] of bar) if (x <= lim) return n; return bar[bar.length - 1][1] - 1; };
  /* faces : [{ canvas, marge, surface? (canvas de la carte de surface) }] */
  function estimer(faces) {
    const A = faces.map(f => {
      const a = analyser(f.canvas, f.marge); if (!a) return null;
      // gros plans des 4 coins (si tous ont trouvé leur échelle) : ils remplacent la mesure faite sur l'image d'ensemble
      const z = f.coinsZoom || [];
      if (z.length === 4 && z.every(c => c && c.sigma && c.vide != null)) { a.coins = z.map(c => c.vide); a.blancCoins = a.bordureClaire ? [0, 0, 0, 0] : z.map(c => Math.max(0, c.blanc - a.ref)); a.zoom = true; }
      return a;
    }).filter(Boolean);
    if (!A.length) return null;
    // coins : écart de chaque coin au coin le plus net (le dessin d'origine est le même pour les 4), plus blanchiment
    const ecartsCoins = A.flatMap(a => { const m = Math.min(...a.coins); return a.coins.map((v, i) => (v - m) + a.blancCoins[i] * 0.6); });
    const pireCoin = Math.max(...ecartsCoins), nbAbimes = ecartsCoins.filter(v => v > 0.06).length;
    let coins = vers(pireCoin, [[0.03, 10], [0.06, 9.5], [0.1, 9], [0.15, 8.5], [0.22, 8], [0.3, 7], [0.4, 6], [0.55, 5]]);
    if (nbAbimes >= 3) coins = Math.min(coins, 8);
    const pireBord = Math.max(...A.flatMap(a => a.bords));
    const bords = vers(pireBord, [[0.01, 10], [0.025, 9.5], [0.05, 9], [0.08, 8.5], [0.12, 8], [0.18, 7], [0.26, 6], [0.36, 5]]);
    // surface : seulement avec le passage lampe (traits sombres de la carte de surface)
    let surface = null;
    const surf = faces.filter(f => f.surface);
    if (surf.length) {
      let pire = 0;
      for (const f of surf) {
        const c = f.surface, dd = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, mx = Math.round(c.width * 0.06), my = Math.round(c.height * 0.06);
        let n = 0, t = 0; for (let y = my; y < c.height - my; y += 2) for (let x = mx; x < c.width - mx; x += 2) { t++; if (dd[(y * c.width + x) * 4] < 150) n++; }
        pire = Math.max(pire, n / t);
      }
      surface = vers(pire, [[0.002, 10], [0.006, 9.5], [0.012, 9], [0.02, 8.5], [0.035, 8], [0.06, 7], [0.1, 6]]);
    }
    return { coins, bords, surface, details: { pireCoin: +pireCoin.toFixed(3), pireBord: +pireBord.toFixed(3), bordureClaire: A.map(a => a.bordureClaire), coinsParFace: A.map(a => a.coins.map(v => +v.toFixed(3))), grosPlans: A.map(a => !!a.zoom) } };
  }
  window.Grading = { analyser, estimer, zoomCoin };
})();
