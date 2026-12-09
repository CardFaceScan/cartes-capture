/* Grades from the assembled sides: shared by the app and the test bench (same code, same result). */
(() => {
function confiances(res, faces, centrage, g, etui) {
  const nf = faces.length, nz = g ? g.details.grosPlans.flat().filter(Boolean).length : 0, nb = g ? g.details.grosPlansBords.flat().filter(Boolean).length : 0;
  const niv = (x, hi, mid) => x >= hi ? 'high' : x >= mid ? 'medium' : 'low';
  const ok = x => x && !x.incomplet;
  const c = {
    centrage: centrage?.beckett == null ? 'low' : ok(centrage.recto) && ok(centrage.verso) ? (centrage.recto.bordureFine ? 'medium' : 'high') : 'medium',
    coins: niv(nz / (4 * nf), 0.85, 0.5),
    bords: niv(nb / (4 * nf), 0.75, 0.4),
    // creases and dents are not yet measured reliably: never more than medium
    surface: (() => { const lampe = res.filter(r => r.surface).length, ras = faces.reduce((t, F) => t + (F.rasants || []).filter(Boolean).length, 0); return lampe === nf && ras >= 3 * nf ? 'medium' : lampe ? 'medium' : 'low'; })()
  };
  if (etui) { c.coins = c.bords = c.surface = 'low'; }
  const refaire = [];
  if (etui) refaire.push('Take the card out of its sleeve or toploader and scan it again.');
  if (c.centrage === 'low') refaire.push('Centering: hold the phone flat, straight above the card, the whole card in the frame, without glare on the borders.');
  if (c.coins === 'low') refaire.push('Corners: about 10 cm away, wait until the corner turns green and the image is sharp, for each of the 8 corners.');
  if (c.bords === 'low') refaire.push('Edges: lay the middle of each edge on the white line, close up, and hold until it turns green.');
  const rasTous = faces.every(F => (F.rasants || []).filter(Boolean).length >= 3);
  if (c.surface === 'low') refaire.push(rasTous && res.some(r => (r.recalees ?? 9) <= 3) ? 'Surface: the views of the full circle could not be lined up with each other, which happens when the card is strongly bent or crumpled. The surface map is missing; creases reaching an edge are still counted.' : 'Surface: do the full circle and the 4 low-angle views, with the light on.');
  return { ...c, refaire };
}

/* Special card stock: what our measures cannot judge.
   die-cut: the outline is not a rectangle, so corners, edges, centering and size measured on a rectangle are wrong.
   clear (acetate, plastic): the background shows through, so the outline, edges and size are unreliable.
   metal: no paper edges to whiten; size is not standard. */
const SPECIALES = {
  decoupe: { libelle: 'die-cut card', nul: ['centrage', 'coins', 'bords'], taille: true, raison: 'die-cut outline (not a rectangle): not measured automatically, check by eye' },
  transparent: { libelle: 'clear card (acetate or plastic)', nul: ['coins', 'bords'], taille: true, raison: 'clear card: the background shows through the edges, not measured automatically' },
  metal: { libelle: 'metal card', nul: ['bords'], taille: true, raison: 'metal card: paper-edge wear does not apply, not measured automatically' }
};
function speciale(carte) {
  if (!carte) return null;
  const m = String(carte.matiere || '').toLowerCase(), k = [];
  if (carte.decoupe && !/perfor|version/i.test(carte.decoupe)) k.push('decoupe'); // only some versions die-cut: left to the user
  if (/ac[ée]tate|plastique|transparent|glow/.test(m)) k.push('transparent');
  if (/m[ée]tal(?!lis)/.test(m) && !/feuille/.test(m)) k.push('metal');
  return k.length ? k : null;
}
const IMPRESSION_COMPTEE = false;
function noter(res, faces, o) {
    let centrage = null, notes = null, mesures = null;
    const cr = Assemblage.centrage(res[0].canvas, o.ratio), cv = res[1] ? Assemblage.centrage(res[1].canvas, o.ratio) : null;
    const okR = cr && !cr.incomplet, okV = cv && !cv.incomplet;
    centrage = { recto: cr, verso: cv, beckett: okR ? Notes.centrageBeckett(cr, okV ? cv : null) : okV ? Notes.centrageBeckett(cv, null) : null };
    let g = null, erreurNotes = null; try { g = Grading.estimer(res.map((r, i) => ({ canvas: r.canvas, marge: Assemblage.MARGE, surfaceMesure: r.surfaceMesure, coinsZoom: r.coinsZoom, bordsZoom: r.bordsZoom, fondFaible: !!(faces[i].fond && faces[i].fond.faibles.length >= 3) }))); } catch (e) { console.error(e); erreurNotes = String(e && e.message || e); o.journal && o.journal('grading error: ' + erreurNotes); }
    notes = { centrage: centrage.beckett, coins: g?.coins ?? null, bords: g?.bords ?? null, surface: g?.surface ?? null, source: 'automatic estimate, offline', raisons: g?.raisons || null, details: g?.details || null, erreur: erreurNotes, nonMesure: g ? null : 'The card outline could not be told apart from the background on either side.' };
    const sp = (o.speciale || []).filter(k => SPECIALES[k]);
    if (sp.length) {
      notes.speciale = sp.map(k => SPECIALES[k].libelle).join(', ');
      for (const k of sp) for (const c of SPECIALES[k].nul) { notes[c] = null; if (notes.raisons) (notes.raisons[c] = notes.raisons[c] || []).unshift('Not graded: ' + SPECIALES[k].raison + '.'); }
      if (g && g.defauts) g.defauts = g.defauts.filter(d => !sp.some(k => (SPECIALES[k].nul.includes('coins') && d.type === 'corner') || (SPECIALES[k].nul.includes('bords') && d.type === 'edge')));
    }
    // factory print lines: a thin line at the same place in both opposite plain borders (shown as possible, no grade impact yet)
    const impression = [];
    for (const [i, r] of res.entries()) {
      const rc = g && g.rects.find(x => x.face === i), ce = i ? cv : cr;
      if (!rc || !ce || ce.incomplet || !ce.px) continue;
      const k = rc.W / ce.px.w; let L = [];
      try { L = Mesure.lignesImpression(r.canvas, rc, { l: ce.px.l * k, r: ce.px.r * k, t: ce.px.t * k, b: ce.px.b * k }); } catch (e) { console.error(e); }
      for (const l of L) impression.push({ face: i, type: 'print', horiz: l.horiz, x: l.x, y: l.y, grave: false, force: l.force, texte: `${i ? 'back' : 'front'}: possible print line (${l.horiz ? 'horizontal' : 'vertical'}), across both borders` });
    }
    // size from the reference sheet (front and back measured separately: averaged when both found)
    const tailles = faces.map(F => F.feuille && F.feuille.ok && F.feuille.largeur ? F.feuille : null).filter(Boolean);
    let taille = null;
    if (tailles.length) { const m = k => +(tailles.reduce((t, f) => t + f[k], 0) / tailles.length).toFixed(2); const f0 = tailles[0];
      const fm = o.format || f0.format_mm, fnom = o.format ? (o.formatNom || 'expected size') : f0.format;
      const w = m('largeur'), h = m('hauteur'), dw = +(w - fm[0]).toFixed(2), dh = +(h - fm[1]).toFixed(2);
      const verdict = Math.max(Math.abs(dw), Math.abs(dh)) > 4 ? 'non-standard' : (dw < -0.6 || dh < -0.6) ? (dw < -1.2 || dh < -1.2 ? 'trimmed' : 'maybe-trimmed') : (dw > 0.8 || dh > 0.8) ? 'larger' : 'standard';
      taille = { largeur: w, hauteur: h, format: fnom, format_mm: fm, ecart_mm: [dw, dh], conicite: Math.max(...tailles.map(f => f.conicite)), verdict, faces: tailles.length }; }
    const bomb = res.map(r => r.bombement).filter(b => b && b.hauteur_mm != null), pireBomb = bomb.sort((a, b) => b.hauteur_mm - a.hauteur_mm)[0] || null;
    const etui = faces.some(F => F.etui && F.etui.detecte && !F.etui.ignore), etuiIgnore = faces.some(F => F.etui && F.etui.detecte && F.etui.ignore);
    if (taille && sp.some(k => SPECIALES[k].taille)) taille.verdict = 'special';
    if (taille && (etui || etuiIgnore)) taille.verdict = 'unreliable'; // the outline measured may be the sleeve's
    mesures = { feuille: faces.map(F => F.feuille ? { ...F.feuille, H: undefined } : null), taille, bombement: res.map(r => r.bombement), etui: faces.map(F => F.etui), fond: faces.map(F => F.fond), etui_suspect: etui || etuiIgnore, impression,
      couleur: faces.map(F => F.feuille && F.feuille.gains ? { gains: F.feuille.gains, lumiere_inegale: F.feuille.lumiereInegale } : null) };
    // warp: only a strong bow lowers the surface grade (PSA tolerates a slight one)
    if (notes.surface != null && pireBomb && pireBomb.niveau === 'strong') { notes.surface = Math.min(notes.surface, 7); notes.raisons && notes.raisons.surface.push(`Card not lying flat: bowed by about ${pireBomb.hauteur_mm.toFixed(1)} mm.`); }
    else if (pireBomb && pireBomb.niveau === 'slight' && notes.raisons) notes.raisons.surface.push(`Slight bow (about ${pireBomb.hauteur_mm.toFixed(1)} mm): usually tolerated.`);
    /* Print defects count in Surface (user's rule, 7 Dec 2026): a print line caps Surface at 9, a strong one at 8.5.
       Off until the detector is validated on real cards: on the first test (9 cards) both lines found were artwork edges. */
    if (IMPRESSION_COMPTEE && impression.length && notes.surface != null) notes.surface = Math.min(notes.surface, impression.some(d => d.force >= 9) ? 8.5 : 9);
    if (impression.length && notes.raisons) notes.raisons.surface.push(`Possible factory print line${impression.length > 1 ? 's' : ''} (${impression.map(d => d.texte.split(':')[0]).join(', ')}): check by eye.`);
    // grades: BGS style, PSA style, our own scale with qualifiers
    notes.globale = Notes.globale(notes); notes.provisoire = notes.globale == null ? Notes.globalePartielle(notes) : null;
    notes.bgs = notes.globale ?? notes.provisoire?.note ?? null;
    notes.psa = Notes.psa(notes, okR ? cr : null, okV ? cv : null);
    const qualifs = [];
    if (notes.psa && notes.psa.qualif === 'OC') qualifs.push('OC');
    if (impression.some(d => d.force >= 9)) qualifs.push('PD?');
    if (taille && (taille.verdict === 'trimmed' || taille.verdict === 'maybe-trimmed')) qualifs.push('SIZE');
    notes.notre = Notes.notre(notes, qualifs);
    // major defects (creases, tears) cap every overall grade, as graders do
    const pl = Notes.plafondDefauts(((notes.details && notes.details.dechirures) || []).length);
    if (pl) { notes.plafond = pl;
      if (notes.globale != null) notes.globale = Math.min(notes.globale, pl.note);
      if (notes.provisoire) notes.provisoire.note = Math.min(notes.provisoire.note, pl.note);
      if (notes.bgs != null) notes.bgs = Math.min(notes.bgs, pl.note);
      if (notes.psa) notes.psa.note = Math.min(notes.psa.note, pl.note);
      if (notes.raisons) notes.raisons.surface.unshift(pl.raison);
      if (notes.notre) { notes.notre.note = Math.min(notes.notre.note, pl.note); notes.notre.qualifs.push('CREASE'); } }
    notes.confiance = confiances(res, faces, centrage, g, etui);
    for (const k of sp) for (const c of SPECIALES[k].nul) notes.confiance[c] = null; // not graded: no confidence badge
    if (sp.length) notes.confiance.refaire = notes.confiance.refaire.filter(t => !SPECIALES[sp[0]].nul.some(c => t.toLowerCase().startsWith({ centrage: 'centering', coins: 'corners', bords: 'edges' }[c])));
    notes.finale = notes.notre ? notes.notre.note : notes.bgs;
    const defauts = [...(g?.defauts || []), ...impression];
    for (let i = 0; i < res.length; i++) defauts.filter(x => x.face === i).forEach((x, j) => { x.numero = j + 1; });
    // the same knock on both sides: each one names the number it has on the other side
    const nomF = i => faces[i] ? faces[i].nom : i;
    for (const d of defauts) if (d.lie) { const o = defauts.find(e => e !== d && e.lie && e.face !== d.face && Math.hypot(e.x - (1 - d.x), e.y - d.y) < 0.2); if (o) d.autre = { face: nomF(o.face), numero: o.numero }; }
    notes.defauts = defauts.map(d => ({ face: faces[d.face] ? faces[d.face].nom : d.face, numero: d.numero, type: d.type, texte: d.texte, grave: !!d.grave, deduit: !!d.deduit, autre: d.autre || null, x: +(d.x ?? 0).toFixed(3), y: +(d.y ?? 0).toFixed(3) }));
    return { centrage, notes, mesures, defauts };
}
window.Noter = { noter, confiances, speciale, SPECIALES };
})();
