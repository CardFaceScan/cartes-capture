/* Reading the card (offline): text recognition on the assembled front (and back), then identification hints:
   category, Pokémon or player name, card number, year, maker, Pokémon set. Everything runs on the phone
   (Tesseract.js, Apache-2.0, files kept in vendor/). The user always checks and confirms. Exposed as window.Lecture. */
(function () {
  let worker = null, donneesP = null;
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u2642/g, ' m').replace(/\u2640/g, ' f').replace(/\s+/g, ' ').trim();
  const lev = (a, b) => { const m = a.length, n = b.length; if (!m) return n; if (!n) return m; let p = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) { const q = [i]; for (let j = 1; j <= n; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; } return p[n]; };

  async function moteur() {
    if (worker) return worker;
    const u = f => new URL(f, location.href).href;
    worker = await Tesseract.createWorker(['eng', 'fra'], 1, { workerPath: u('vendor/worker.min.js'), corePath: u('vendor/'), langPath: u('vendor/lang'), gzip: true });
    return worker;
  }
  async function pokemon() {
    if (donneesP) return donneesP;
    const [n, c] = await Promise.all([fetch('donnees/pokemon_noms.json').then(r => r.json()), fetch('donnees/pokemon_cartes.json').then(r => r.json())]);
    donneesP = { noms: n, sets: c.sets, cartes: c.cartes, affichage: c.affichage || {}, clesNoms: Object.keys(n), clesCartes: Object.keys(c.cartes) };
    return donneesP;
  }
  /* Part of the card, enlarged (small print reads better at ~2× size). */
  function morceau(canvas, marge, y0, y1, echelle, x0 = 0, x1 = 1, gris = true) {
    const W = canvas.width, H = canvas.height, mx = W * marge / (1 + 2 * marge), my = H * marge / (1 + 2 * marge), cw = W - 2 * mx, ch = H - 2 * my;
    const sx = mx + cw * x0, sw = cw * (x1 - x0), sy = my + ch * y0, sh = ch * (y1 - y0), c = document.createElement('canvas'); c.width = Math.round(sw * echelle); c.height = Math.round(sh * echelle);
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(canvas, sx, sy, sw, sh, 0, 0, c.width, c.height);
    if (!gris) return c;
    // grey levels stretched between the 2nd and 98th percentiles: small print on holo or coloured bands reads better
    const d = x.getImageData(0, 0, c.width, c.height), v = d.data, h = new Uint32Array(256);
    for (let i = 0; i < v.length; i += 4) { const l = Math.round(0.299 * v[i] + 0.587 * v[i + 1] + 0.114 * v[i + 2]); v[i] = l; h[l]++; }
    const n = v.length / 4; let a = 0, b = 255, c2 = 0; for (let k = 0; k < 256; k++) { c2 += h[k]; if (c2 < n * 0.02) a = k; if (c2 < n * 0.98) b = k; }
    for (let i = 0; i < v.length; i += 4) { const l = Math.max(0, Math.min(255, (v[i] - a) * 255 / Math.max(20, b - a))); v[i] = v[i + 1] = v[i + 2] = l; }
    x.putImageData(d, 0, 0); return c;
  }
  const MARQUES = ['Panini', 'Topps', 'Upper Deck', 'Fleer', 'Donruss', 'Bowman', 'Score', 'SkyBox', 'Hoops', 'Prizm', 'Select', 'Optic', 'Mosaic', 'Leaf', 'Stadium Club', 'Chrome', 'Finest', 'Futera', 'Pinnacle', 'Pacific', 'Collector\'s Choice', 'National Treasures', 'Immaculate', 'Contenders', 'Hoops', 'Flair', 'Ultra', 'Metal'];
  const INDICES_POKEMON = /\b(hp|pv|ps|kp|pokemon|pokémon|weakness|faiblesse|resistance|résistance|retreat|retraite|basic|de base|stage|niveau|evolves|évolution|nintendo|game freak|creatures)\b/i;
  const INDICES_SPORT = /\b(nba|nfl|mlb|nhl|fifa|uefa|rookie|rc|panini|topps|upper deck|fleer|donruss|bowman)\b/i;
  const INDICES_MAGIC = /\b(wizards of the coast|creature|instant|sorcery|enchantment|artifact|planeswalker|mana)\b/i;
  const INDICES_YUGI = /\b(konami|atk\/|def\/|spell card|trap card|effect)\b/i;

  /* faces: [canvas front, canvas back], marge: background share around the card. Returns suggestions. */
  async function lire(faces, marge, catalogue) {
    const w = await moteur(), t0 = performance.now();
    const recto = faces[0], txt = [];
    const lireBout = async (c, psm) => { await w.setParameters({ tessedit_pageseg_mode: psm }); const r = await w.recognize(c); return r.data; };
    const haut = await lireBout(morceau(recto, marge, 0, 0.2, 1.6, 0, 1, false), '6'), haut2 = await lireBout(morceau(recto, marge, 0, 0.14, 2), '6');
    const basC = await lireBout(morceau(recto, marge, 0.8, 1, 2.2, 0, 1, false), '6');
    const basG = await lireBout(morceau(recto, marge, 0.86, 1, 3, 0, 0.55), '6'), basD = await lireBout(morceau(recto, marge, 0.86, 1, 3, 0.45, 1), '6');
    const bas = { text: [basC.text, basG.text, basD.text].join('\n') };
    // the middle of the card only helps to tell the category (Weakness, HP, makers…): skipped when the edges were enough
    const assez = /\d\s*\/\s*\d/.test(bas.text) && INDICES_POKEMON.test((haut.text || '') + bas.text);
    const tout = assez ? { text: '' } : await lireBout(morceau(recto, marge, 0.14, 0.86, 0.8), '3');
    for (const d of [haut, haut2, bas, tout]) txt.push(d.text || '');
    const T = txt.join('\n'), lignesHaut = ((haut.text || '') + '\n' + (haut2.text || '')).split('\n').map(s => s.trim()).filter(Boolean).map(l => l.replace(/(?:[ée]volution de|evolves from|stage|niveau)\s*[:\-]?\s*\S+/gi, ''));
    const res = { texte: T.slice(0, 2000), duree_ms: 0, categorie: null, nom: null, numero: null, total: null, annee: null, marque: null, serie: null, saison: null, candidats: [], confiance: {} };
    // category
    const nP = (T.match(new RegExp(INDICES_POKEMON.source, 'gi')) || []).length, nS = (T.match(new RegExp(INDICES_SPORT.source, 'gi')) || []).length;
    if (nP >= 2 && nP >= nS) res.categorie = 'Pokémon'; else if (INDICES_MAGIC.test(T)) res.categorie = 'Magic: The Gathering'; else if (INDICES_YUGI.test(T)) res.categorie = 'Yu-Gi-Oh!'; else if (nS >= 1) res.categorie = /\bnba\b|basket/i.test(T) ? 'Basketball' : null;
    // card number "43/108", "TG03/TG30", "121/088"
    const mNum = /(?:^|[^A-Za-z0-9])((?:TG|GG|SV|RC|SWSH|XY|SM|BW|H)?\d{1,3}[a-z]?)\s*\/\s*((?:TG|GG|SV|RC|SWSH|XY|SM|BW|H)?\d{1,3})\b/.exec((bas.text || '') + '\n' + T);
    if (mNum) { res.numero = mNum[1].replace(/^0+(?=\d)/, ''); res.total = mNum[2]; }
    const mNo = /(?:#|No\.?\s?)(\d{1,4}[A-Z]?)\b/.exec(T); if (!res.numero && mNo) res.numero = mNo[1];
    // year: copyright first, then a season "2023-24"
    const mAn = /[©Ⓒ@]\s*(?:\d{4}\s*[-–]\s*)?((?:19|20)\d{2})/.exec(T) || /\b((?:19[5-9]|20[0-3])\d)\b/.exec(bas.text || '');
    if (mAn && +mAn[1] <= new Date().getFullYear()) res.annee = +mAn[1];
    const mSa = /\b((?:19|20)\d{2})\s*[-–]\s*(\d{2})\b/.exec(T); if (mSa) res.saison = `${mSa[1]}-${mSa[2]}`;
    for (const m of MARQUES) if (new RegExp('\\b' + m.replace(/[.*+?^${}()|[\]\\']/g, '\\$&') + '\\b', 'i').test(T)) { res.marque = m; break; }
    // name: Pokémon (any language) on the top lines; otherwise a known player, otherwise the most name-like line
    if (res.categorie === 'Pokémon' || !res.categorie) {
      const P = await pokemon(); let best = null;
      const mots = lignesHaut.flatMap(l => l.split(/[^A-Za-zÀ-ÿ'’.\-♂♀]+/)).filter(m => m.length >= 3);
      for (const m of mots) { const n = norm(m);
        for (const k of P.clesNoms) { if (Math.abs(k.length - n.length) > 2) continue; const d = lev(n, k), tol = k.length >= 8 ? 2 : k.length >= 6 ? 1 : 0; if (d <= tol && (!best || d < best.d || (d === best.d && k.length > best.k.length))) best = { k, d, mot: m }; } }
      if (best) {
        const [en, langue] = P.noms[best.k]; res.categorie = res.categorie || 'Pokémon';
        res.nom = best.d === 0 ? best.mot.replace(/^./, c => c.toUpperCase()) : en; res.nomLu = best.mot; res.nomAnglais = en; res.langue = langue; res.confiance.nom = best.d === 0 ? 'high' : 'medium';
        // matching cards: same species (name starts with it), then number and set size
        const base = norm(en).replace(/ [mf]$/, ''), suffixe = /\b(ex|gx|v|vmax|vstar|break|lv\.?x|prime|legend)\b/i.exec(lignesHaut.join(' '));
        const cands = [];
        for (const k of P.clesCartes) { if (k !== base && !k.startsWith(base + ' ') && !k.startsWith(base + 'm') && !k.startsWith(base + 'f') && !k.startsWith(base + '-') && !k.startsWith(base + "'")) continue;
          for (const [si, num] of P.cartes[k]) { const s = P.sets[si]; let sc = 0;
            if (res.numero && norm(num) === norm(res.numero)) sc += 5;
            if (res.total && s[4] && +String(res.total).replace(/\D/g, '') === s[4]) sc += 3;
            if (res.annee && Math.abs(s[3] - res.annee) <= 1) sc += 2;
            if (suffixe && k.includes(suffixe[1].toLowerCase())) sc += 1;
            if (sc >= 5) cands.push({ nom: k, affichage: P.affichage[k] || k, set: s[1], serie: s[2], annee: s[3], numero: num, total: s[4], score: sc }); } }
        cands.sort((a, b) => b.score - a.score);
        res.candidats = cands.slice(0, 5);
        if (cands[0] && (!cands[1] || cands[0].score > cands[1].score)) { res.serie = cands[0].set; res.nomCarte = P.affichage[cands[0].nom] || cands[0].nom; if (res.langue === 'en' || best.d > 0) res.nom = res.nomCarte; res.annee = res.annee || cands[0].annee; res.confiance.serie = cands[0].score >= 8 ? 'high' : 'medium'; }
      }
    }
    if (!res.nom && catalogue && catalogue.joueurs) {
      let best = null; const nT = norm(T);
      for (const j of catalogue.joueurs) { const n = norm(j.nom); if (nT.includes(n)) { best = j; break; } }
      if (best) { res.nom = best.nom; res.categorie = res.categorie || 'Basketball'; res.confiance.nom = 'high'; }
    }
    if (!res.nom) { // most name-like line: two or three capitalised words, no digits
      const lignes = T.split('\n').map(s => s.trim()).filter(s => /^([A-ZÀ-Ý][A-Za-zÀ-ÿ'’.\-]+)(\s+[A-ZÀ-Ý][A-Za-zÀ-ÿ'’.\-]+){1,2}$/.test(s) && s.length <= 32);
      if (lignes[0]) { res.nom = lignes[0]; res.confiance.nom = 'low'; }
    }
    if (res.marque && res.saison && !res.serie) res.serie = res.marque;
    res.duree_ms = Math.round(performance.now() - t0);
    return res;
  }
  async function terminer() { if (worker) { try { await worker.terminate(); } catch (e) {} worker = null; } }
  window.Lecture = { lire, terminer, _norm: norm, _lev: lev };
})();
