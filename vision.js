/* Recognising a card by its picture (offline). The phone compares the scanned front with fingerprints of
   reference cards loaded from a file (Pokémon, Magic, Yu-Gi-Oh!). A fingerprint is only numbers:
   a 63-bit picture hash and an 8×11 map of where the drawing has edges. No picture of the reference cards
   is kept on the phone or shown. Same computation as outils/empreintes.py. Exposed as window.Vision. */
(function () {
  const BW = 256, BH = 352, INT = 0.05, TAILLE = 96;
  const index = {}; // source -> { cartes, octets }

  /* 1-D DCT-II (orthonormal) matrix for 32 points, only the first 8 rows are needed. */
  const DCT = []; for (let k = 0; k < 8; k++) { const r = new Float64Array(32), s = k ? Math.sqrt(2 / 32) : Math.sqrt(1 / 32); for (let n = 0; n < 32; n++) r[n] = s * Math.cos(Math.PI * (n + 0.5) * k / 32); DCT.push(r); }

  /* canvas: the assembled front with its margin (marge as in Assemblage.MARGE). */
  function empreinte(canvas, marge) {
    const W = canvas.width, H = canvas.height, mx = W * marge / (1 + 2 * marge), my = H * marge / (1 + 2 * marge), cw = W - 2 * mx, ch = H - 2 * my;
    const c = document.createElement('canvas'); c.width = BW; c.height = BH;
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(canvas, mx + cw * INT, my + ch * INT, cw * (1 - 2 * INT), ch * (1 - 2 * INT), 0, 0, BW, BH);
    const d = x.getImageData(0, 0, BW, BH).data, g = new Float64Array(BW * BH);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const boites = (src, w, h, bw, bh) => { const ow = Math.floor(w / bw), oh = Math.floor(h / bh), o = new Float64Array(ow * oh);
      for (let y = 0; y < oh * bh; y++) for (let xx = 0; xx < ow * bw; xx++) o[Math.floor(y / bh) * ow + Math.floor(xx / bw)] += src[y * w + xx];
      for (let i = 0; i < o.length; i++) o[i] /= bw * bh; return { o, ow, oh }; };
    // picture hash: 32×32 grey, low frequencies of the DCT, above or below their median
    const g32 = boites(g, BW, BH, 8, 11).o, t = new Float64Array(8 * 32);
    for (let k = 0; k < 8; k++) for (let xx = 0; xx < 32; xx++) { let s = 0; for (let y = 0; y < 32; y++) s += DCT[k][y] * g32[y * 32 + xx]; t[k * 32 + xx] = s; }
    const f = []; for (let k = 0; k < 8; k++) for (let l = 0; l < 8; l++) { let s = 0; for (let xx = 0; xx < 32; xx++) s += DCT[l][xx] * t[k * 32 + xx]; f.push(s); }
    const ac = f.slice(1), med = [...ac].sort((a, b) => a - b)[31], out = new Uint8Array(TAILLE);
    for (let i = 0; i < 63; i++) if (ac[i] > med) out[i >> 3] |= 128 >> (i & 7);
    // edge map: 64×88 grey, gradient strength in 11×8 blocks, normalised
    const { o: g64 } = boites(g, BW, BH, 4, 4), gw = 64, gh = 88, m = new Float64Array(63 * 87);
    for (let y = 0; y < 77; y++) for (let xx = 0; xx < 56; xx++) { const gx = Math.abs(g64[y * gw + xx + 1] - g64[y * gw + xx]), gy = Math.abs(g64[(y + 1) * gw + xx] - g64[y * gw + xx]); m[y * 56 + xx] = Math.hypot(gx, gy); }
    const b = boites(m, 56, 77, 7, 7).o; let mu = 0; for (const v of b) mu += v; mu /= b.length; let sd = 0; for (const v of b) sd += (v - mu) ** 2; sd = Math.sqrt(sd / b.length) + 1e-6;
    for (let i = 0; i < 88; i++) { const q = Math.max(-127, Math.min(127, Math.round((b[i] - mu) / sd * 32))); out[8 + i] = q & 255; }
    return out;
  }
  const BITS = new Uint8Array(256); for (let i = 0; i < 256; i++) BITS[i] = (i & 1) + BITS[i >> 1];
  function distance(a, o, p) { // a: query, o: index bytes, p: offset
    let h = 0; for (let i = 0; i < 8; i++) h += BITS[a[i] ^ o[p + i]];
    let s = 0; for (let i = 8; i < TAILLE; i++) { const u = (a[i] << 24 >> 24) - (o[p + i] << 24 >> 24); s += u * u; }
    return h / 63 + Math.sqrt(s / 88) / 32 / 1.41;
  }
  function charger(d) { // d: parsed fingerprint file
    const bin = atob(d.donnees), o = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i);
    index[d.source] = { cartes: d.cartes, octets: o, n: d.n }; return d.n;
  }
  const SOURCES = { 'Pokémon': 'pokemon', 'Magic: The Gathering': 'magic', 'Yu-Gi-Oh!': 'yugioh' };
  /* Best matches. categorie limits the search to one game when known. Returns [{nom, serie, numero, total, annee, ref, distance, ecart}] */
  function chercher(canvas, marge, categorie, n = 5) {
    const srcs = categorie && SOURCES[categorie] ? [SOURCES[categorie]] : Object.keys(index);
    const q = empreinte(canvas, marge), top = [];
    for (const s of srcs) { const I = index[s]; if (!I) continue;
      for (let k = 0; k < I.n; k++) { const dd = distance(q, I.octets, k * TAILLE);
        if (top.length < 40 || dd < top[top.length - 1].d) { top.push({ d: dd, s, k }); top.sort((a, b) => a.d - b.d); if (top.length > 40) top.pop(); } } }
    // one line per distinct card (reprints with the same picture are grouped, the closest kept first)
    const res = [], vus = new Set();
    for (const t of top) { const c = index[t.s].cartes[t.k], cle = t.s + '|' + c[0] + '|' + c[1] + '|' + c[2]; if (vus.has(cle)) continue; vus.add(cle);
      res.push({ source: t.s, nom: c[0], serie: c[1], numero: c[2], total: c[3], annee: c[4], ref: c[5], distance: +t.d.toFixed(3) }); if (res.length >= n) break; }
    // gap to the first different name: a clear gap means the picture alone identifies the card
    if (res[0]) { const autre = res.find(r => r.nom !== res[0].nom); res[0].ecart = autre ? +(autre.distance - res[0].distance).toFixed(3) : 1; }
    return res;
  }
  window.Vision = { empreinte, charger, chercher, charges: () => Object.fromEntries(Object.entries(index).map(([k, v]) => [k, v.n])), SOURCES };
})();
