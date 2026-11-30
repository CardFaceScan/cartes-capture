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

  const vers = (x, bar) => { for (const [lim, n] of bar) if (x <= lim) return n; return bar[bar.length - 1][1] - 1; };
  /* faces : [{ canvas, marge, surface? (canvas de la carte de surface) }] */
  function estimer(faces) {
    const A = faces.map(f => analyser(f.canvas, f.marge)).filter(Boolean);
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
    return { coins, bords, surface, details: { pireCoin: +pireCoin.toFixed(3), pireBord: +pireBord.toFixed(3), bordureClaire: A.map(a => a.bordureClaire), coinsParFace: A.map(a => a.coins.map(v => +v.toFixed(3))) } };
  }
  window.Grading = { analyser, estimer };
})();
