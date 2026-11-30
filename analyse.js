/* Analyse d'image côté téléphone : qualité de prise de vue, cadre de la carte, QR PSA.
   Aucun envoi réseau. Exposé dans window.Analyse. */
(function () {
  function canvasFrom(src, maxSide) {
    const w0 = src.naturalWidth || src.width, h0 = src.naturalHeight || src.height;
    const k = Math.min(1, maxSide / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
    c.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  function gray(c, x = 0, y = 0, w = c.width, h = c.height) {
    const d = c.getContext('2d', { willReadFrequently: true }).getImageData(x, y, w, h).data;
    const g = new Uint8ClampedArray(w * h);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    return { g, w, h, rgba: d };
  }
  function otsu(g) {
    const hst = new Array(256).fill(0); for (const v of g) hst[v]++;
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hst[i];
    let sB = 0, wB = 0, max = 0, t = 128; const n = g.length;
    for (let i = 0; i < 256; i++) {
      wB += hst[i]; if (!wB) continue; const wF = n - wB; if (!wF) break;
      sB += i * hst[i]; const b = wB * wF * (sB / wB - (sum - sB) / wF) ** 2;
      if (b > max) { max = b; t = i; }
    }
    return t;
  }

  /* Cadre de la carte : modèle du fond pris sur le pourtour de la photo,
     puis lignes et colonnes dont une large part diffère du fond. */
  function cadre(c) {
    const { rgba, w, h } = gray(c);
    const m = Math.max(2, Math.round(Math.min(w, h) * 0.03));
    let r = 0, gg = 0, b = 0, n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x >= m && x < w - m && y >= m && y < h - m) continue;
      const i = (y * w + x) * 4; r += rgba[i]; gg += rgba[i + 1]; b += rgba[i + 2]; n++;
    }
    r /= n; gg /= n; b /= n;
    let dev = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x >= m && x < w - m && y >= m && y < h - m) continue;
      const i = (y * w + x) * 4; dev += Math.abs(rgba[i] - r) + Math.abs(rgba[i + 1] - gg) + Math.abs(rgba[i + 2] - b);
    }
    dev /= n;
    const seuil = Math.max(45, dev * 2.2);
    const rows = new Float32Array(h), cols = new Float32Array(w);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const d = Math.abs(rgba[i] - r) + Math.abs(rgba[i + 1] - gg) + Math.abs(rgba[i + 2] - b);
      if (d > seuil) { rows[y]++; cols[x]++; }
    }
    const span = (arr, len, frac) => {
      let a = -1, z = -1;
      for (let i = 0; i < arr.length; i++) if (arr[i] / len > frac) { if (a < 0) a = i; z = i; }
      return [a, z];
    };
    const [y0, y1] = span(rows, w, 0.35), [x0, x1] = span(cols, h, 0.35);
    if (x0 < 0 || y0 < 0 || x1 - x0 < w * 0.2 || y1 - y0 < h * 0.2) return { trouve: false, fondUni: dev < 40 };
    const bw = x1 - x0, bh = y1 - y0;
    return {
      trouve: true, fondUni: dev < 40,
      x: x0 / w, y: y0 / h, w: bw / w, h: bh / h,
      remplissage: (bw * bh) / (w * h),
      ratio: Math.max(bw, bh) / Math.min(bw, bh),
      touche: x0 <= 1 || y0 <= 1 || x1 >= w - 2 || y1 >= h - 2
    };
  }

  function qualite(img) {
    const c = canvasFrom(img, 800);
    const { g, w, h } = gray(c);
    // netteté : variance du laplacien sur la zone centrale
    let s = 0, s2 = 0, n = 0;
    const x0 = Math.round(w * 0.15), x1 = Math.round(w * 0.85), y0 = Math.round(h * 0.15), y1 = Math.round(h * 0.85);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = y * w + x;
      const l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
      s += l; s2 += l * l; n++;
    }
    const nettete = s2 / n - (s / n) ** 2;
    let lum = 0, brul = 0, noir = 0;
    for (const v of g) { lum += v; if (v >= 250) brul++; if (v <= 12) noir++; }
    lum /= g.length;
    const cad = cadre(c);
    const res = {
      largeur: img.naturalWidth || img.width, hauteur: img.naturalHeight || img.height,
      nettete: Math.round(nettete), luminosite: Math.round(lum),
      reflets: +(100 * brul / g.length).toFixed(1), sombre: +(100 * noir / g.length).toFixed(1), cadre: cad, alertes: []
    };
    const A = res.alertes;
    const dejaRedressee = cad.trouve && cad.remplissage > 0.7 && Math.abs(Math.min(cad.ratio, 9) - 1.4) < 0.08; // image issue de la capture guidée
    if (Math.min(res.largeur, res.hauteur) < (dejaRedressee ? 700 : 1500)) A.push(['rouge', 'Résolution trop faible : utilisez l\'appareil photo, pas une capture d\'écran.']);
    if (nettete < 60) A.push(['rouge', 'Photo floue : rapprochez-vous moins, touchez la carte à l\'écran pour faire la mise au point.']);
    else if (nettete < 140) A.push(['orange', 'Netteté moyenne : tenez le téléphone à deux mains ou appuyez-le.']);
    if (lum < 70) A.push(['orange', 'Image sombre : rapprochez-vous d\'une fenêtre ou d\'une lampe, sans flash.']);
    if (lum > 200) A.push(['orange', 'Image surexposée : éloignez la source de lumière.']);
    if (res.reflets > 2.5) A.push(['rouge', 'Reflets importants : inclinez légèrement la carte ou le boîtier, éteignez le flash.']);
    else if (res.reflets > 0.8) A.push(['orange', 'Quelques reflets : vérifiez que le numéro et le texte restent lisibles.']);
    if (!cad.trouve) A.push(['orange', 'Carte non repérée : posez-la sur un fond uni et sombre, sans autre objet autour.']);
    else {
      if (cad.touche) A.push(['orange', 'La carte touche le bord : reculez un peu pour voir les quatre coins.']);
      if (cad.remplissage < 0.25) A.push(['orange', 'Carte trop petite dans l\'image : rapprochez-vous.']);
    }
    if (!cad.fondUni) A.push(['info', 'Fond chargé : un fond uni sombre (tissu, feuille noire) facilite la détection.']);
    res.verdict = A.some(a => a[0] === 'rouge') ? 'rouge' : A.some(a => a[0] === 'orange') ? 'orange' : 'vert';
    return res;
  }

  function decodeGris(gr, mode) {
    let { g, w, h } = gr;
    if (mode === 'otsu') { const t = otsu(g); g = g.map(v => (v > t ? 255 : 0)); }
    const P = Math.round(Math.max(w, h) * 0.1), W = w + 2 * P, H = h + 2 * P;
    const rgba = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = g[y * w + x], o = ((y + P) * W + x + P) * 4; rgba[o] = rgba[o + 1] = rgba[o + 2] = v;
    }
    const r = window.jsQR(rgba, W, H, { inversionAttempts: 'dontInvert' });
    return r && r.data;
  }

  /* QR : image entière en gris avec marge blanche (600 puis 900 px), puis tuiles. */
  function qr(img) {
    if (!window.jsQR) return null;
    for (const S of [600, 900, 1200]) {
      const c = canvasFrom(img, S), gr = gray(c);
      for (const mode of ['brut', 'otsu']) { const d = decodeGris(gr, mode); if (d) return { texte: d, methode: `entière ${S}px ${mode}` }; }
    }
    const big = canvasFrom(img, 2400);
    for (const frac of [0.5, 0.35]) {
      const tw = Math.round(big.width * frac), th = Math.round(big.height * frac);
      const step = Math.round(Math.min(tw, th) / 2);
      for (let y = 0; y <= big.height - th; y += step) for (let x = 0; x <= big.width - tw; x += step) {
        const t = document.createElement('canvas'); const k = Math.min(1, 700 / tw);
        t.width = Math.round(tw * k); t.height = Math.round(th * k);
        t.getContext('2d').drawImage(big, x, y, tw, th, 0, 0, t.width, t.height);
        const gr = gray(t);
        for (const mode of ['brut', 'otsu']) { const d = decodeGris(gr, mode); if (d) return { texte: d, methode: `tuile ${frac}` }; }
      }
    }
    return null;
  }

  function certDepuisQR(texte) {
    const m = /psacard\.com\/cert\/(\d{6,10})/i.exec(texte || '');
    return m ? m[1] : null;
  }

  async function chargerImage(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    await new Promise((ok, ko) => { img.onload = ok; img.onerror = () => ko(new Error('Format non lisible (HEIC sur ordinateur ?). Prenez la photo depuis le téléphone.')); img.src = url; });
    return img;
  }
  function versBlob(img, maxSide, q) {
    const c = canvasFrom(img, maxSide);
    return new Promise(ok => c.toBlob(ok, 'image/jpeg', q));
  }

  window.Analyse = { qualite, qr, certDepuisQR, chargerImage, versBlob, canvasFrom };
})();
