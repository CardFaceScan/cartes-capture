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
  async function lire(faces, marge, catalogue, opts = {}) {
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
    // sports cards (or anything not clearly a trading card game): the back carries the name, number and copyright in plain print
    const tT = txt.join('\n'), estTcg = /pok|magic|yu-gi|lorcana/i.test(opts.categorie || '') || (tT.match(new RegExp(INDICES_POKEMON.source, 'gi')) || []).length >= 2 || INDICES_MAGIC.test(tT) || INDICES_YUGI.test(tT);
    let dos = null;
    if (faces[1] && !estTcg) {
      const v = faces[1], bandes = [];
      // narrow overlapping bands read much better than the whole top half (big name lines get lost among the small print)
      for (const [a, b] of [[0.03, 0.16], [0.13, 0.27], [0.25, 0.4]]) bandes.push((await lireBout(morceau(v, marge, a, b, 1.5), '6')).text || '');
      const dN = await lireBout(morceau(v, marge, 0.02, 0.12, 2.5, 0.75, 1), '7'), dB = await lireBout(morceau(v, marge, 0.86, 0.93, 3, 0.1, 0.9), '6');
      dos = { haut: bandes.join('\n'), num: dN.text || '', bas: dB.text || '' }; txt.push(dos.haut, dos.num, dos.bas);
    }
    const T = txt.join('\n'), lignesHaut = ((haut.text || '') + '\n' + (haut2.text || '')).split('\n').map(s => s.trim()).filter(Boolean).map(l => l.replace(/(?:[ée]volution de|evolves from|stage|niveau)\s*[:\-]?\s*\S+/gi, ''));
    const res = { texte: T.slice(0, 2000), duree_ms: 0, categorie: null, nom: null, numero: null, total: null, annee: null, marque: null, serie: null, saison: null, candidats: [], confiance: {} };
    // category
    const nP = (T.match(new RegExp(INDICES_POKEMON.source, 'gi')) || []).length, nS = (T.match(new RegExp(INDICES_SPORT.source, 'gi')) || []).length;
    if (nP >= 2 && nP >= nS) res.categorie = 'Pokémon'; else if (INDICES_MAGIC.test(T)) res.categorie = 'Magic: The Gathering'; else if (INDICES_YUGI.test(T)) res.categorie = 'Yu-Gi-Oh!'; else if (nS >= 1) res.categorie = /\bnba\b|basket/i.test(T) ? 'Basketball' : null;
    if (opts.categorie) res.categorie = opts.categorie; // chosen by the user on the home screen
    // card number "43/108", "TG03/TG30", "121/088"
    const mNum = /(?:^|[^A-Za-z0-9])((?:TG|GG|SV|RC|SWSH|XY|SM|BW|H)?\d{1,3}[a-z]?)\s*\/\s*((?:TG|GG|SV|RC|SWSH|XY|SM|BW|H)?\d{1,3})\b/.exec((bas.text || '') + '\n' + T);
    if (mNum) { res.numero = mNum[1].replace(/^0+(?=\d)/, ''); res.total = mNum[2]; }
    // Pokémon number missing: the small print at the bottom left read again, larger, as scattered text
    if (!res.numero && (res.categorie === 'Pokémon' || (opts && opts.categorie === 'Pokémon'))) {
      const bg = await lireBout(morceau(recto, marge, 0.88, 0.995, 4, 0, 0.6), '11'); bas.text += '\n' + (bg.text || ''); txt.push(bg.text || '');
      const m2 = /(?:^|[^A-Za-z0-9])((?:TG|GG|SV|RC|SWSH|XY|SM|BW|H)?\d{1,3}[a-z]?)\s*\/\s*((?:TG|GG|SV|RC|SWSH|XY|SM|BW|H)?\d{1,3})\b/.exec(bg.text || '');
      if (m2) { res.numero = m2[1].replace(/^0+(?=\d)/, ''); res.total = m2[2]; }
      // the slash of "098/182" is often read as 4, 1, l or |: kept only as a guess, confirmed later against the card list
      else { let m3 = /\b(\d{3})[41lI|\\](\d{3})\b/.exec(bg.text || ''); if (m3) res.devine = { numero: m3[1].replace(/^0+(?=\d)/, ''), total: m3[2] };
        // only part of it read ("085/18", "085"): a three-digit number with a leading zero is kept as a guess
        // "27/1110": the rarity dot printed right after the total read as a digit
        else if ((m3 = /(?:^|[^\d])(\d{1,3})\s*\/\s*(\d{2,3})\d(?!\d)/.exec(bg.text || ''))) res.devine = { numero: m3[1].replace(/^0+(?=\d)/, ''), total: m3[2] };
        else { const m4 = /(?:^|[^\d])(0\d{2})\s*(?:[\/|]\s*(\d{1,3}))?/.exec(bg.text || ''); if (m4) res.devine = { numero: m4[1].replace(/^0+(?=\d)/, ''), total: m4[2] || '', partiel: true }; } }
    }
    // "#12" style numbers are sports cards: never for Pokémon, and never the "HP 220" of the top line
    const mNo = /(?:#|No\.?\s?)(\d{1,4}[A-Z]?)\b/.exec(bas.text || ''); if (!res.numero && mNo && res.categorie !== 'Pokémon' && !(opts && opts.categorie === 'Pokémon')) res.numero = mNo[1];
    // number printed alone in the top corner of a sports card back ("27", "RC-12")
    if (!res.numero && dos && res.categorie !== 'Pokémon') { const mD = /(?:^|\s)#?([A-Z]{1,4}-\d{1,4}|\d{1,4})\s*$/.exec(dos.num.trim()); if (mD) res.numero = mD[1]; }
    // year: copyright first, then a season "2023-24"
    const mAn = /[©Ⓒ@]\s*(?:\d{4}\s*[-–]\s*)?((?:19|20)\d{2})/.exec(T) || /((?:19|20)\d{2})\s*\S?\s*[A-Za-z]?[oó0]k[eé]m[oa0]n/i.exec(T) || /\b((?:19[5-9]|20[0-3])\d)\b/.exec(bas.text || '');
    if (mAn && +mAn[1] <= new Date().getFullYear()) res.annee = +mAn[1];
    const mSa = /\b((?:19|20)\d{2})\s*[-–]\s*(\d{2})\b/.exec(T); if (mSa) res.saison = `${mSa[1]}-${mSa[2]}`;
    // basketball and hockey seasons straddle two years; the copyright year is the first one (© 2025 → 2025-26)
    if (!res.saison && res.annee && dos && /basket|hockey/i.test(res.categorie || '')) res.saison = `${res.annee}-${String((res.annee + 1) % 100).padStart(2, '0')}`;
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
            else if (res.numero && lev(norm(num), norm(res.numero)) === 1) sc += 3; // one digit misread
            if (res.total && s[4] && +String(res.total).replace(/\D/g, '') === s[4]) sc += 3;
            else if (res.total && s[4] && lev(String(+String(res.total).replace(/\D/g, '')), String(s[4])) === 1) sc += 2;
            if (!res.numero && res.devine && norm(num) === norm(res.devine.numero)) { const tt = String(+res.devine.total || ''); // guessed number confirmed by the card list
              if (tt && s[4] === +tt) sc += 8; else if (res.devine.partiel && (!tt || String(s[4]).startsWith(tt))) sc += tt ? 7 : 5; }
            if (res.annee && Math.abs(s[3] - res.annee) <= 1) sc += 2;
            if (suffixe && k.includes(suffixe[1].toLowerCase())) sc += 1;
            if (sc >= 5) cands.push({ nom: k, affichage: P.affichage[k] || k, set: s[1], serie: s[2], annee: s[3], numero: num, total: s[4], score: sc }); } }
        if (cands[0] && !res.numero && res.devine && cands[0].score >= 8) { res.numero = cands[0].numero; res.total = String(cands[0].total); }
        // name only: every card of this Pokémon is a possible match, to pick from
        if (!cands.length) for (const k of P.clesCartes) { if (k !== base && !k.startsWith(base + ' ')) continue; for (const [si, num] of P.cartes[k]) { const s = P.sets[si]; cands.push({ nom: k, affichage: P.affichage[k] || k, set: s[1], serie: s[2], annee: s[3], numero: num, total: s[4], score: (suffixe && k.includes(suffixe[1].toLowerCase()) ? 1 : 0) + (res.annee ? Math.max(0, 2 - Math.abs(s[3] - res.annee)) : 0) }); } }
        // same score: the year read on the card first, then the newest
        const ecartAn = c => res.annee ? Math.abs(c.annee - res.annee) : 0;
        cands.sort((a, b) => b.score - a.score || ecartAn(a) - ecartAn(b) || b.annee - a.annee);
        res.candidats = cands.slice(0, 8);
        // number read with one wrong digit, but only one card of this Pokémon fits: the card list gives the right number
        if (cands[0] && cands[0].score >= 5 && (!cands[1] || cands[0].score > cands[1].score) && res.numero && norm(cands[0].numero) !== norm(res.numero)) { res.numeroLu = res.numero; res.numero = cands[0].numero; res.total = String(cands[0].total); }
        else if (cands[0] && cands[0].score >= 5 && (!cands[1] || cands[0].score > cands[1].score) && res.numero && norm(cands[0].numero) === norm(res.numero) && res.total && +res.total !== cands[0].total) res.total = String(cands[0].total); // total misread
        if (cands[0] && cands[0].score >= 5 && (!cands[1] || cands[0].score > cands[1].score)) { res.serie = cands[0].set; res.nomCarte = P.affichage[cands[0].nom] || cands[0].nom; if (res.langue === 'en' || best.d > 0 || norm(best.mot) === norm(en)) res.nom = res.nomCarte; res.annee = res.annee || cands[0].annee; res.confiance.serie = cands[0].score >= 8 ? 'high' : 'medium'; }
      }
    }
    // no name read, but a number like "121/088": the card list may know a single card with that number in a set of that size
    if (!res.nom && res.numero && res.total && (res.categorie === 'Pokémon' || opts.categorie === 'Pokémon')) {
      const P = await pokemon(), tot = +String(res.total).replace(/\D/g, ''), cands = [];
      for (const k of P.clesCartes) for (const [si, num] of P.cartes[k]) { const st = P.sets[si]; if (st[4] === tot && norm(num) === norm(res.numero)) cands.push({ nom: k, affichage: P.affichage[k] || k, set: st[1], serie: st[2], annee: st[3], numero: num, total: st[4], score: 8 }); }
      res.candidats = cands.slice(0, 8);
      /* Number only, no name read: only a suggestion to confirm. Japanese, Korean and Chinese cards share numbers with English sets
         (a Japanese Pikachu was taken for a Magmortar), and their names are not read by the text recognition. */
      if (cands.length === 1) { res.suggestion = cands[0].affichage; res.confiance.nom = 'low'; }
    }
    // a player of the loaded lists, found in the text even when misread by a letter or two ("OUBRBE")
    if (!res.nom && opts.joueurs && opts.joueurs.length && !/pok|magic|yu-gi|lorcana/i.test(res.categorie || '')) {
      const mots = norm(T).replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(m => m.length >= 3), tolM = m => m.length >= 7 ? 2 : m.length >= 5 ? 1 : 0;
      const proche = (a, b) => Math.abs(a.length - b.length) <= 2 && lev(a, b) <= tolM(b);
      const nT2 = ' ' + norm(T).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ') + ' ';
      let best = null;
      for (const e of opts.joueurs) {
        const [j, eqs] = Array.isArray(e) ? e : [e, ''];
        const p = norm(j).replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(x => x.length >= 2 && !/^(jr|sr|ii|iii|iv)$/.test(x)); if (p.length < 2) continue;
        const nom = p[p.length - 1], pre = p[0]; if (nom.length < 4) continue;
        let sc = 0; for (let i = 0; i < mots.length; i++) if (proche(mots[i], nom)) { const avant = mots[i - 1] || ''; sc = Math.max(sc, (mots[i] === nom ? 2 : 1) + (avant && proche(avant, pre) ? 3 : 0)); }
        if (!sc) continue;
        // the team printed on the card (city or nickname, e.g. "PHILADELPHIA 76ERS")
        if (eqs && String(eqs).split(/\s*\/\s*/).some(t => norm(t).replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 4).some(w => nT2.includes(' ' + w + ' ')))) sc += 2;
        const cle = p.join(' '); // "Kelly Oubre Jr." and "Kelly Oubre" are the same player
        if (!best || sc > best.sc) best = { j, sc, n: 1, cle }; else if (sc === best.sc && best.cle !== cle) best.n++; else if (sc === best.sc && j.length > best.j.length && /[A-Z]/.test(j.slice(-3))) best.j = j;
      }
      if (best && best.n === 1 && best.sc >= 3) { res.nom = best.j; res.confiance.nom = best.sc >= 5 ? 'high' : 'medium'; }
    }
    if (!res.nom && catalogue && catalogue.joueurs) {
      let best = null; const nT = norm(T);
      for (const j of catalogue.joueurs) { const n = norm(j.nom); if (nT.includes(n)) { best = j; break; } }
      if (best) { res.nom = best.nom; res.categorie = res.categorie || 'Basketball'; res.confiance.nom = 'high'; }
    }
    // key cards in the catalogue: the player's cards whose printed clues are read on this card
    if (res.nom && catalogue && catalogue.cartes) {
      const sq = x => norm(x).replace(/[^a-z0-9]/g, ''), nT = sq(T), cands = [];
      for (const c of catalogue.cartes) {
        if (!c.indices_texte || !(c.joueurs || []).some(j => norm(j) === norm(res.nom))) continue;
        let sc = 0; for (const k of c.indices_texte) if (nT.includes(sq(k))) sc += 3;
        if (c.numero && res.numero && norm(c.numero) === norm(res.numero)) sc += 4;
        if (sc >= 3) cands.push({ id: c.id, serie_id: c.serie_id, numero: c.numero, score: sc });
      }
      cands.sort((a, b) => b.score - a.score);
      if (cands.length) {
        res.cartesCles = cands.slice(0, 5);
        const c0 = cands[0];
        if (!cands[1] || c0.score > cands[1].score) {
          const se = (catalogue.series || []).find(x => x.id === c0.serie_id);
          res.carteId = c0.id; if (se && !res.serie) res.serie = se.libelle; if (c0.numero && !res.numero) res.numero = c0.numero;
          res.confiance.serie = c0.score >= 6 ? 'high' : 'medium';
        }
      }
    }
    if (!res.nom) { // most name-like line (the back first: plain print): two or three capitalised words, no digits, not a scrap
      const titre = x => /[a-z]/.test(x) ? x : x.toLowerCase().replace(/(^|[\s\-'’])\S/g, c => c.toUpperCase());
      const brutes = ((dos ? dos.haut + '\n' : '') + T).split('\n').map(s => s.trim().replace(/^[^A-Za-zÀ-ÿ]+/, '').replace(/[^A-Za-zÀ-ÿ.]+$/, ''));
      // on a sports back the name sits right above the team / position line
      const iPos = brutes.findIndex(l => /\b(forward|guard|center|pitcher|catcher|outfield|infield|quarterback|wide receiver|running back|linebacker|defen[cs]e|goalie|goaltender|winger|midfielder|striker)\b/i.test(l));
      if (iPos > 0) { const c = brutes.slice(Math.max(0, iPos - 2), iPos).reverse().find(l => /^[A-Za-zÀ-ÿ'’.\-]+(\s+[A-Za-zÀ-ÿ'’.\-]+){1,3}$/.test(l) && l.replace(/[^A-Za-zÀ-ÿ]/g, '').length >= 6); if (c) brutes.unshift(c); }
      const lignes = brutes.filter(s => /^([A-ZÀ-Ý][A-Za-zÀ-ÿ'’.\-]+)(\s+[A-ZÀ-Ý][A-Za-zÀ-ÿ'’.\-]+){1,3}$/.test(s) && s.length <= 32
        && s.replace(/[^A-Za-zÀ-ÿ]/g, '').length >= 7 && s.split(/\s+/).filter(w => !/^(jr|sr|ii|iii)\.?$/i.test(w)).every(w => w.replace(/[^A-Za-zÀ-ÿ]/g, '').length >= 2) && !/\b(rookie|card|topps|panini|forward|guard|center|record)\b/i.test(s));
      if (lignes[0]) { res.nom = titre(lignes[0]); res.confiance.nom = 'low'; }
    }
    if (res.marque && res.saison && !res.serie) res.serie = res.marque;
    res.duree_ms = Math.round(performance.now() - t0);
    return res;
  }
  async function terminer() { if (worker) { try { await worker.terminate(); } catch (e) {} worker = null; } }
  /* Plain text of a picture (used by the signature game to drop signatures that come with the name printed). */
  async function texte(source) { const w = await moteur(); await w.setParameters({ tessedit_pageseg_mode: '11' }); const r = await w.recognize(source); return r.data.text || ''; }
  window.Lecture = { lire, terminer, texte, _norm: norm, _lev: lev };
})();
