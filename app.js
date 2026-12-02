/* App structure: four tabs (Library, Catalogue, Scan, Learn) and the account screen.
   Data on the phone (IndexedDB, see DB in capture.js):
   - cartes: the scans (unchanged, exported as before)
   - exemplaires: the user's physical cards. One card can have several scans. Linked to a catalogue card (carte_ref) or "to identify".
   - suivis: watchlist. Target = a catalogue card (to buy) or one of my cards (to follow its value).
   - prix: market prices, per catalogue card + grade + date + currency + source. Empty until a price source is chosen. */
(() => {
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* Search key: lower case, accents and other marks removed, any script kept (Japanese, Korean, Chinese, Thai…). */
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}#/ ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const urls = []; const url = b => { if (!b) return ''; const u = URL.createObjectURL(b); urls.push(u); return u; };
const libererUrls = () => urls.splice(0).forEach(u => URL.revokeObjectURL(u));
const vign = (b, alt) => b ? `<img class="vign" alt="${esc(alt)}" src="${url(b)}">` : '<span class="vign">no photo</span>';

/* ---------- Catalogue helpers ---------- */
const CAT = () => (window.Capture ? Capture.cat() : { cartes: [], series: [], joueurs: [] });
let serieParId = {}, joueurParNom = {}, catIndex = [], refParId = {}, FICHIERS = [], indexe = 0;
/* Catalogue files (Topps checklists, Pokémon sets…): loaded from a file on the phone (Account), kept in IndexedDB under 'catalogue-<source>'. Not published with the app. */
async function chargerTopps() {
  try {
    const L = (await DB.tout('donnees')).filter(o => String(o.id).startsWith('catalogue-') && o.json);
    FICHIERS = L.map(o => { const d = JSON.parse(o.json); d.source = d.source || o.id.slice(10); d.charge = o.charge; return d; });
    indexe = 0;
  } catch (e) { console.error(e); }
}
function indexer() {
  const C = CAT(); if (!C.cartes || !C.cartes.length) return false;
  const cle = C.cartes.length + FICHIERS.reduce((n, d) => n + d.cartes.length, 0) + ':' + FICHIERS.length; if (indexe === cle && catIndex.length) return true;
  serieParId = Object.fromEntries(C.series.map(s => [s.id, s]));
  joueurParNom = Object.fromEntries(C.joueurs.map(j => [norm(j.nom), j]));
  catIndex = C.cartes.map(c => { const s = serieParId[c.serie_id] || {}; return { c, s, cat: c.categorie || s.categorie || 'Basketball', fab: s.fabricant || '', an: parseInt(s.saison, 10) || null, txt: norm([s.libelle, s.nom, s.fabricant, c.id.replace(/-+/g, ' '), c.numero && '#' + c.numero, c.numero, ...(c.joueurs || [])].join(' ')) }; });
  for (const F of FICHIERS) {
    const P = F.produits.map(p => { const se = { id: p.id, nom: p.nom, libelle: p.nom, saison: p.saison, fabricant: p.fabricant, categorie: p.categorie, produit: p }; serieParId[p.id] = se; return se; });
    const R = F.raretes || [], NO = F.noms || [], VA = F.variantes || [];
    for (const [pi, si, n, nom, eq, rc, ri, vm, ni] of F.cartes) {
      const se = P[pi], sec = se.produit.sections[si], ra = ri != null ? R[ri] : null;
      /* Rarity: official name when the file has one per card (Pokémon), else the section tier (Topps). niveau = common scale for the filter. */
      const rarete = ra ? ra.nom || null : sec.rarete || null, niveau = ra ? ra.niveau || null : sec.rarete || null;
      const noms = ni != null ? NO[ni] : null, variantes = vm ? VA.filter((v, i) => vm & (1 << i)) : null;
      const c = { id: `${se.id}:${si}:${n}`, serie_id: se.id, numero: n, joueurs: [nom], equipe: eq, rc: !!rc, section: sec.nom, sectionIdx: si, src: F.source, rarete, niveau, noms, variantes };
      catIndex.push({ c, s: se, cat: se.categorie, fab: se.fabricant, an: se.produit.annee, niv: niveau, txt: norm([se.nom, ...Object.values(se.produit.noms || {}), se.produit.code, sec.nom, n, '#' + n, nom, ...Object.values(noms || {}), eq, rc ? 'rookie rc' : '', rarete].join(' ')) });
    }
  }
  refParId = Object.fromEntries(catIndex.map(x => [x.c.id, x]));
  indexe = cle;
  return true;
}
const getRef = id => (refParId[id] || {}).c || null;
const libelleRef = r => { const s = serieParId[r.serie_id] || {}; return `${s.libelle || r.serie_id}${r.numero ? ' #' + r.numero : ''}`; };
/* Content supplied for training only (guides) is never shown: such cards show their identification only. */
const affichable = r => !r.source || !/jamais affich|never shown|entraînement/i.test(r.source);
function chercherCatalogue(q, n = 30) {
  const t = norm(q).split(' ').filter(Boolean); if (!t.length) return [];
  return catIndex.filter(x => t.every(m => x.txt.includes(m))).slice(0, n);
}
/* Match a card from its fields (after a scan or a quick add). One clear match only.
   Number "098/182" → number 98 + set size 182 (used to pick the set). Names are compared in every language the catalogue knows (c.noms). */
const numCle = v => { const m = String(v || '').trim().replace(/^#/, '').split('/'); const n = norm(m[0]).replace(/\s/g, ''); return { n: /^\d+$/.test(n) ? String(+n) : n, total: m[1] ? norm(m[1]).replace(/^[a-z]+/, '').replace(/^0+/, '') : '' }; };
function trouverRef(ch) {
  if (!ch) return null;
  const j = norm(ch.joueur).replace(/\s/g, ''), { n: num, total } = numCle(ch.numero), an = (String(ch.saison || '').match(/\d{4}/) || [])[0];
  if (!j || !num) return null;
  const nomOk = c => [...(c.joueurs || []), ...Object.values(c.noms || {})].some(p => norm(p).replace(/\s/g, '') === j);
  let L = catIndex.filter(x => numCle(x.c.numero).n === num && nomOk(x.c));
  if (an) { const L2 = L.filter(x => String(x.s.saison || '').startsWith(an) || x.an === +an); if (L2.length) L = L2; }
  if (L.length > 1 && total) { const L2 = L.filter(x => { const p = x.s.produit || {}; return String(p.total_imprime || '') === total || (p.sections || []).some(sc => String(sc.total || '') === total); }); if (L2.length) L = L2; }
  if (L.length > 1 && ch.serie) { const sr = norm(ch.serie); const L2 = L.filter(x => { const t = norm([x.s.nom, (x.s.produit || {}).code].join(' ')); return sr && (t.includes(sr) || sr.split(' ').every(m => t.includes(m))); }); if (L2.length) L = L2; }
  return L.length === 1 ? L[0].c.id : null;
}

/* ---------- Navigation ---------- */
let pile = []; // sub-screens history (copy, catalogue card, quick add, account)
const ONGLETS = { library: '#biblio', catalogue: '#catalogue', scan: '#accueil', learn: '#learn', compte: '#compte', copie: '#copie', ref: '#refFiche', ajout: '#ajout' };
let rafraichir = false;
function onglet(t, empiler) {
  if (!ONGLETS[t]) t = 'scan';
  if (empiler) { const cur = document.querySelector('.onglet:not([hidden])'); if (cur && !(cur.dataset.onglet === t && rafraichir)) pile.push(cur.dataset.onglet); } else if (['library', 'catalogue', 'scan', 'learn'].includes(t)) pile = [];
  document.querySelectorAll('.onglet').forEach(e => e.hidden = e !== $(ONGLETS[t]));
  $('#vue').hidden = true; $('#fiche').hidden = true;
  const racine = ['copie', 'ref', 'ajout', 'compte'].includes(t) ? (pile.find(x => ['library', 'catalogue', 'scan', 'learn'].includes(x)) || 'library') : t;
  document.querySelectorAll('#tabs [data-tab]').forEach(b => { if (b.dataset.tab === racine) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if (t === 'library') renderBiblio(); if (t === 'catalogue') renderCatalogue(); if (t === 'compte') renderCompte(); if (t === 'scan') bandeauCertif();
  try { localStorage.setItem('onglet', ['library', 'catalogue', 'scan', 'learn'].includes(t) ? t : racine); } catch (e) {}
  scrollTo(0, 0);
}
function retour() { const p = pile.pop(); onglet(p || 'library'); }
document.addEventListener('click', e => {
  const t = e.target.closest('#tabs [data-tab]'); if (t) { if (t.dataset.tab !== 'scan') App.aCertifier = null; return onglet(t.dataset.tab); }
  if (e.target.closest('.btnCompte')) return onglet('compte', true);
  if (e.target.closest('[data-retour]')) return retour();
});

/* ---------- Data ---------- */
const tous = async m => { try { return await DB.tout(m); } catch (e) { return []; } };
async function charger() {
  const [ex, su, sc] = await Promise.all([tous('exemplaires'), tous('suivis'), tous('cartes')]);
  return { ex, su, sc: Object.fromEntries(sc.map(s => [s.id, s])) };
}
const noteScan = s => s && s.notes ? (s.notes.finale ?? s.notes.globale ?? s.notes.provisoire?.note ?? null) : null;
const certifie = (x, sc) => !!(x.dernier_scan && sc[x.dernier_scan] && sc[x.dernier_scan].type === 'carte' && !sc[x.dernier_scan].incomplet && noteScan(sc[x.dernier_scan]) != null);
const nomEx = x => x.champs.joueur || (x.carte_ref ? '' : 'Unidentified card');
/* Old scans (before v10) become cards of the library, once. */
async function migrer() {
  const { ex, sc } = await charger(), lies = new Set(ex.flatMap(x => x.scans || []));
  for (const s of Object.values(sc)) {
    if (lies.has(s.id) || s.brouillon || !s.faces || !s.faces.length) continue;
    const ch = s.champs || {};
    await creerDepuisScan(s, null, ch.statut !== 'Wanted');
  }
}
async function creerDepuisScan(s, exId, possede) {
  const ch = s.champs || {};
  let x = exId ? await DB.get(exId, 'exemplaires') : null;
  const ref = (s.lecture && s.lecture.carteId) || trouverRef(ch);
  const champs = { categorie: ch.categorie || '', joueur: ch.joueur || '', saison: ch.saison || '', serie: ch.serie || '', numero: ch.numero || '', variante: ch.variante || '', tirage: ch.tirage || '', notes: ch.notes || '' };
  if (!x) x = { id: uid('x'), cree: s.cree || new Date().toISOString(), origine: 'scan', possede, carte_ref: null, champs: {}, scans: [], photos: [], mini: [], officiel: null, prix_paye: '', lieu: '', valeur: null };
  else for (const k of Object.keys(champs)) if (!champs[k]) champs[k] = x.champs[k] || ''; // certifying: keep what the card already had
  Object.assign(x, { modifie: new Date().toISOString(), champs, carte_ref: x.carte_ref || ref || null, dernier_scan: s.id, possede: exId ? x.possede : possede });
  if (!x.scans.includes(s.id)) x.scans.push(s.id);
  if (ch.officiel_note) x.officiel = { organisme: ch.officiel_organisme, note: ch.officiel_note, certificat: ch.officiel_certificat };
  if (ch.prix) x.prix_paye = ch.prix; if (ch.lieu) x.lieu = ch.lieu;
  x.ident = x.carte_ref ? 'identified' : 'to_identify';
  await DB.put(x, 'exemplaires');
  if (!x.possede && !exId) await suivre('exemplaire', x.id, true);
  return x;
}

/* ---------- Watchlist ---------- */
async function suivi(typ, id) { return (await tous('suivis')).find(w => w.cible_type === typ && w.cible_id === id) || null; }
async function suivre(typ, id, on) {
  const w = await suivi(typ, id);
  if (on && !w) await DB.put({ id: uid('w'), cible_type: typ, cible_id: id, cree: new Date().toISOString(), prix_cible: null, note: '' }, 'suivis');
  if (!on && w) await DB.suppr(w.id, 'suivis');
}

/* ---------- Library ---------- */
let bVue = 'mine', bStatut = '';
async function renderBiblio() {
  libererUrls();
  const { ex, su, sc } = await charger();
  const watched = new Set(su.filter(w => w.cible_type === 'exemplaire').map(w => w.cible_id));
  const mine = ex.filter(x => x.possede);
  $('#nbMine').textContent = mine.length ? `(${mine.length})` : ''; $('#nbWatch').textContent = su.length ? `(${su.length})` : '';
  const cats = [...new Set(ex.map(x => x.champs.categorie).filter(Boolean))].sort();
  const cv = $('#bCat').value; $('#bCat').innerHTML = '<option value="">All</option>' + cats.map(c => `<option>${esc(c)}</option>`).join(''); $('#bCat').value = cats.includes(cv) ? cv : '';
  $('#bStatut').hidden = bVue !== 'mine';
  const fabEx = x => (x.carte_ref && (serieParId[(getRef(x.carte_ref) || {}).serie_id] || {}).fabricant) || x.champs.fabricant || '';
  const fabs = [...new Set(ex.map(fabEx).filter(Boolean))].sort(); const fv = $('#bFab').value;
  $('#bFab').innerHTML = '<option value="">All</option>' + fabs.map(c => `<option>${esc(c)}</option>`).join(''); $('#bFab').value = fabs.includes(fv) ? fv : '';
  const q = norm($('#bRech').value), cat = $('#bCat').value, fab = $('#bFab').value, tri = $('#bTri').value;
  let L;
  if (bVue === 'mine') {
    L = mine.map(x => ({ x, s: sc[x.dernier_scan], cert: certifie(x, sc) }));
    L = L.filter(o => (!cat || o.x.champs.categorie === cat) && (!fab || fabEx(o.x) === fab)
      && (!bStatut || (bStatut === 'certified' ? o.cert : bStatut === 'not_certified' ? !o.cert : o.x.ident === 'to_identify'))
      && (!q || norm([nomEx(o.x), o.x.champs.serie, o.x.champs.saison, o.x.champs.numero, o.x.carte_ref && libelleRef(getRef(o.x.carte_ref) || {})].join(' ')).includes(q)));
    L.sort(tri === 'annee' ? (a, b) => (parseInt(b.x.champs.saison, 10) || 0) - (parseInt(a.x.champs.saison, 10) || 0) : tri === 'note' ? (a, b) => (noteScan(b.s) ?? -1) - (noteScan(a.s) ?? -1) : tri === 'nom' ? (a, b) => nomEx(a.x).localeCompare(nomEx(b.x)) : (a, b) => String(b.x.modifie || b.x.cree).localeCompare(String(a.x.modifie || a.x.cree)));
    $('#bListe').innerHTML = L.length ? L.map(o => ligneEx(o.x, o.s, o.cert, watched.has(o.x.id))).join('')
      : `<p class="small">${mine.length ? 'No card matches.' : 'No card yet. Add one with “+ Add a card”, from the Catalogue, or with a certified scan.'}</p>`;
  } else {
    const C = CAT(), exPar = Object.fromEntries(ex.map(x => [x.id, x]));
    L = su.map(w => w.cible_type === 'exemplaire' ? { w, x: exPar[w.cible_id] } : { w, r: C.cartes.find(c => c.id === w.cible_id) }).filter(o => o.x || o.r);
    L = L.filter(o => !q || norm(o.x ? [nomEx(o.x), o.x.champs.serie, o.x.champs.saison] : [libelleRef(o.r), ...(o.r.joueurs || [])]).includes(q));
    L.sort((a, b) => String(b.w.cree).localeCompare(String(a.w.cree)));
    $('#bListe').innerHTML = L.length ? L.map(o => o.x ? ligneEx(o.x, sc[o.x.dernier_scan], certifie(o.x, sc), true) : ligneRef(o.r, true)).join('')
      : '<p class="small">Nothing watched yet. Tap “Watch” on a catalogue card (a card you want to buy) or on one of your cards (to follow its value).</p>';
  }
}
function ligneEx(x, s, cert, watched) {
  const r = x.carte_ref && getRef(x.carte_ref), g = cert ? noteScan(s) : null;
  const sous = [String(x.champs.serie || '').startsWith(x.champs.saison) ? '' : x.champs.saison, x.champs.serie, x.champs.numero && '#' + x.champs.numero].filter(Boolean).join(' ') || (r ? libelleRef(r) : x.champs.categorie);
  const badges = (cert ? '<span class="badge b-cert">Certified</span>' : '<span class="badge b-noncert">Not certified</span>')
    + (x.ident === 'to_identify' ? '<span class="badge b-ident">To identify</span>' : '') + (x.officiel ? `<span class="badge b-graded">${esc(x.officiel.organisme)} ${esc(x.officiel.note)}</span>` : '')
    + (watched ? '<span class="badge b-watch">Watched</span>' : '') + (!x.possede ? '<span class="badge b-noncert">Not mine</span>' : '');
  const img = (s && s.mini && s.mini[0]) || (x.mini && x.mini[0]);
  return `<button type="button" class="carte" data-ex="${esc(x.id)}">${vign(img, nomEx(x))}<span><b>${esc(nomEx(x) || (r ? (r.joueurs || []).join(', ') : ''))}</b><span class="sous">${esc(sous)}</span><br>${badges}</span><span class="note">${g != null ? esc(g) + '<small>grade</small>' : ''}</span></button>`;
}
function ligneRef(r, watched) {
  const sec = r.sectionIdx != null ? (serieParId[r.serie_id] || {}).produit.sections[r.sectionIdx] : null;
  return `<button type="button" class="carte" data-ref="${esc(r.id)}"><span class="vign">catalogue</span><span><b>${esc((r.joueurs || []).join(', '))}</b><span class="sous">${esc(libelleRef(r))}${sec ? ' · ' + esc(titre(sec.nom)) : ''}</span><br>${r.rc ? '<span class="badge b-ident">RC</span>' : ''}${r.rarete && r.niveau !== 'Common' ? `<span class="badge b-r${rangR(r.niveau)}">${esc(r.rarete)}</span>` : ''}${watched ? '<span class="badge b-watch">Watched · to buy</span>' : ''}</span><span></span></button>`;
}
$('#bVue').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; bVue = b.dataset.v; document.querySelectorAll('#bVue [data-v]').forEach(x => x.setAttribute('aria-pressed', x === b)); renderBiblio(); });
$('#bStatut').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; bStatut = b.dataset.s; document.querySelectorAll('#bStatut [data-s]').forEach(x => x.setAttribute('aria-pressed', x === b)); renderBiblio(); });
['#bRech', '#bCat', '#bFab', '#bTri'].forEach(s => $(s).addEventListener('input', () => renderBiblio()));
$('#btnAjout').onclick = () => { $('#menuAjout').hidden = !$('#menuAjout').hidden; };
$('#menuAjout').addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return; $('#menuAjout').hidden = true;
  if (b.dataset.a === 'rapide') { viderAjout(); onglet('ajout', true); }
  if (b.dataset.a === 'catalogue') { onglet('catalogue'); setTimeout(() => $('#kRech').focus(), 50); }
  if (b.dataset.a === 'scan') { App.aCertifier = null; onglet('scan'); }
});
document.addEventListener('click', e => {
  const x = e.target.closest('[data-ex]'); if (x && !e.target.closest('#copie [data-action]')) return ouvrirEx(x.dataset.ex);
  const r = e.target.closest('[data-ref]'); if (r) return ouvrirRef(r.dataset.ref);
});

/* ---------- One of my cards ---------- */
async function ouvrirEx(id) {
  const x = await DB.get(id, 'exemplaires'); if (!x) return;
  const s = x.dernier_scan ? await DB.get(x.dernier_scan) : null, sc = s ? { [s.id]: s } : {}, cert = certifie(x, sc), w = await suivi('exemplaire', x.id);
  const r = x.carte_ref && getRef(x.carte_ref);
  libererUrls();
  const N = (s && s.notes) || {}, ann = (s && s.annotes) || {};
  const photos = s && s.images ? s.images.map((b, i) => `<figure><img alt="${esc(s.faces[i])}" src="${url(ann[s.faces[i]] || b)}"><figcaption>${i ? 'Back' : 'Front'}</figcaption></figure>`).join('')
    : (x.photos || []).map((b, i) => `<figure><img alt="${i ? 'back' : 'front'}" src="${url(b)}"><figcaption>${i ? 'Back' : 'Front'} (quick photo)</figcaption></figure>`).join('');
  const sousN = cert ? `<div class="globale"><b>${esc(noteScan(s))}</b><span>Certified grade · our scale</span><small>Scan of ${esc(String(s.cree).slice(0, 10))}${N.bgs != null ? ' · BGS style ≈ ' + esc(N.bgs) : ''}${N.psa ? ' · PSA style ≈ ' + esc(N.psa.note) : ''}</small></div>
    <div class="notes">${[['Centering', N.centrage], ['Corners', N.coins], ['Edges', N.bords], ['Surface', N.surface]].map(([l, v]) => `<div><b>${v == null ? '—' : esc(v)}</b><span>${l}</span></div>`).join('')}<div><b>${esc(noteScan(s))}</b><span>Grade</span></div></div>`
    + (N.defauts && N.defauts.length ? `<ol class="defauts">${N.defauts.map(d => `<li class="${d.grave ? 'grave' : ''}"><b>${d.face === 'recto' ? 'F' : 'B'}${d.numero ?? ''}</b> ${esc(d.texte)}</li>`).join('')}</ol>` : '')
    : `<p class="alerte">Not certified: ${x.origine === 'rapide' ? 'quick photos are not detailed enough to grade the card.' : x.origine === 'catalogue' ? 'added from the catalogue, without photos.' : s && s.notes && s.notes.speciale ? 'special card (' + esc(s.notes.speciale) + '), no overall grade could be measured.' : 'the scan was not complete enough for an overall grade.'} Use “Certify this card” for a full guided scan.</p>`;
  const v = k => esc(x.champs[k] || '');
  $('#copie').innerHTML = `<div class="tete"><button type="button" class="retour" data-retour>← Back</button></div>
   <h1>${esc(nomEx(x) || (r ? (r.joueurs || []).join(', ') : 'Card'))}</h1>
   <p>${cert ? '<span class="badge b-cert">Certified</span>' : '<span class="badge b-noncert">Not certified</span>'}${x.ident === 'to_identify' ? '<span class="badge b-ident">To identify</span>' : ''}${x.officiel ? `<span class="badge b-graded">${esc(x.officiel.organisme)} ${esc(x.officiel.note)}</span>` : ''}${!x.possede ? '<span class="badge b-noncert">Not mine</span>' : ''}</p>
   ${sousN}
   <div class="faces">${photos}</div>
   <p>${r ? `Catalogue: <a href="#" data-ref="${esc(r.id)}" style="color:var(--ink)">${esc(libelleRef(r))}</a>` : '<span class="small wait">Not linked to a catalogue card yet: we will identify it. You can also search it below.</span>'}</p>
   ${r ? '' : '<input id="xRech" type="search" placeholder="Find this card in the catalogue"><div id="xCands"></div>'}
   <div class="barre"><button type="button" data-action="watch">${w ? 'Stop watching' : 'Watch'}</button><button type="button" class="prim" data-action="certifier">${cert ? 'Scan again' : 'Certify this card'}</button></div>
   <h2>Details</h2>
   <form id="xForm" autocomplete="off">
    <label for="xCat">Category</label><select id="xCat">${$('#aCat').innerHTML}</select>
    <label for="xNom">Player or character</label><input id="xNom" list="dlJoueurs" value="${v('joueur')}">
    <div class="g2"><div><label for="xAn">Season / year</label><input id="xAn" value="${v('saison')}"></div><div><label for="xNum">Number</label><input id="xNum" value="${v('numero')}"></div></div>
    <label for="xSerie">Set</label><input id="xSerie" list="dlSeries" value="${v('serie')}">
    <div class="g2"><div><label for="xVar">Variant</label><input id="xVar" value="${v('variante')}"></div><div><label for="xPrix">Paid / asking price</label><input id="xPrix" value="${esc(x.prix_paye || '')}"></div></div>
    <label for="xPoss">This card is</label><select id="xPoss"><option value="1">In my cards</option><option value="0">Watchlist (not mine)</option></select>
    <label for="xNotes">Notes</label><textarea id="xNotes">${v('notes')}</textarea>
    <p class="small">Market value: not available yet.</p>
    <div class="barre"><button type="submit" class="prim">Save</button><button type="button" data-action="suppr">Remove from library</button></div>
   </form>`;
  $('#xCat').value = x.champs.categorie || ''; $('#xPoss').value = x.possede ? '1' : '0';
  const C = $('#copie');
  C.onclick = async e => {
    const a = e.target.closest('[data-action]'); if (!a) return;
    if (a.dataset.action === 'watch') { await suivre('exemplaire', x.id, !w); rafraichir = true; await ouvrirEx(x.id); rafraichir = false; return; }
    if (a.dataset.action === 'certifier') { App.aCertifier = x.id; if (x.champs.categorie) { try { localStorage.setItem('categorie', x.champs.categorie); } catch (er) {} $('#hCat').value = x.champs.categorie; } return onglet('scan'); }
    if (a.dataset.action === 'lier') { x.carte_ref = a.dataset.id; x.ident = 'identified'; const rr = getRef(a.dataset.id), ss = serieParId[rr.serie_id] || {};
      x.champs.joueur = x.champs.joueur || (rr.joueurs || [])[0] || ''; x.champs.numero = x.champs.numero || rr.numero || ''; x.champs.saison = x.champs.saison || ss.saison || ''; x.champs.serie = x.champs.serie || ss.nom || '';
      x.champs.categorie = x.champs.categorie || ss.categorie || 'Basketball'; await DB.put(x, 'exemplaires'); rafraichir = true; await ouvrirEx(x.id); rafraichir = false; return; }
    if (a.dataset.action === 'suppr') {
      if (a.dataset.ok !== '1') { a.dataset.ok = '1'; a.textContent = 'Confirm: remove (its scans stay in Account → Transfer)'; return; }
      await suivre('exemplaire', x.id, false); await DB.suppr(x.id, 'exemplaires'); return retour();
    }
  };
  const xr = $('#xRech'); if (xr) xr.oninput = () => { $('#xCands').innerHTML = chercherCatalogue(xr.value, 8).map(o => `<button type="button" class="carte" data-action="lier" data-id="${esc(o.c.id)}"><span class="vign">catalogue</span><span><b>${esc((o.c.joueurs || []).join(', '))}</b><span class="sous">${esc(libelleRef(o.c))}</span></span><span>Link</span></button>`).join(''); };
  $('#xForm').onsubmit = async e => {
    e.preventDefault(); const g = id => $(id).value.trim();
    Object.assign(x.champs, { categorie: g('#xCat'), joueur: g('#xNom'), saison: g('#xAn'), numero: g('#xNum'), serie: g('#xSerie'), variante: g('#xVar'), notes: g('#xNotes') });
    x.prix_paye = g('#xPrix'); x.possede = $('#xPoss').value === '1'; x.modifie = new Date().toISOString();
    if (!x.carte_ref) { const ref = trouverRef(x.champs); if (ref) { x.carte_ref = ref; x.ident = 'identified'; } }
    await DB.put(x, 'exemplaires'); if (!x.possede) await suivre('exemplaire', x.id, true);
    retour();
  };
  onglet('copie', true);
}

/* ---------- Catalogue ---------- */
const titre = t => t && t !== String(t).toUpperCase() ? String(t) : String(t || '').toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase()).replace(/\b(Rc|Ssp|Sp|Fdi|Mlb|Nfl|Nba|Ufc|Wwe|Mls|Ii|Iii|Iv|Uefa|Gpk)\b/g, m => m.toUpperCase());
const rangR = r => ({ 'Common': 1, 'Uncommon': 2, 'Rare': 3, 'Very rare': 4, 'Ultra rare': 5, 'Hit': 4 }[r] || 0);
let kMax = 40;
function renderCatalogue() {
  if (!indexer()) { $('#kListe').innerHTML = '<p class="small">Loading the catalogue…</p>'; setTimeout(renderCatalogue, 400); return; }
  const remplir = (sel, vals, lib = v => v) => { const v0 = $(sel).value; $(sel).innerHTML = '<option value="">All</option>' + vals.map(v => `<option value="${esc(v)}">${esc(lib(v))}</option>`).join(''); $(sel).value = vals.map(String).includes(v0) ? v0 : ''; };
  if ($('#kCat').dataset.cle !== String(indexe)) {
    remplir('#kCat', [...new Set(catIndex.map(x => x.cat))].sort());
    remplir('#kFab', [...new Set(catIndex.map(x => x.fab).filter(Boolean))].sort());
    remplir('#kRar', ['Common', 'Uncommon', 'Rare', 'Very rare', 'Ultra rare', 'Hit'].filter(n => catIndex.some(x => x.niv === n)));
    remplir('#kAn', [...new Set(catIndex.map(x => x.an).filter(Boolean))].sort((a, b) => b - a));
    $('#kCat').dataset.cle = String(indexe);
  }
  const nSeries = new Set(catIndex.map(x => x.c.serie_id)).size;
  $('#catInfo').textContent = `${catIndex.length.toLocaleString('en')} cards, ${nSeries} sets so far. The catalogue grows with the cards you scan.`;
  const q = $('#kRech').value, cat = $('#kCat').value, fab = $('#kFab').value, an = +$('#kAn').value || 0, rar = $('#kRar').value;
  let L = q.trim() ? chercherCatalogue(q, 3000) : catIndex;
  L = L.filter(x => (!cat || x.cat === cat) && (!fab || x.fab === fab) && (!an || x.an === an) && (!rar || x.niv === rar));
  L = L.map((x, i) => [x, i]).sort((a, b) => (b[0].an || 0) - (a[0].an || 0) || String(a[0].s.libelle).localeCompare(String(b[0].s.libelle)) || a[1] - b[1]).map(y => y[0]);
  $('#kListe').innerHTML = L.length ? L.slice(0, kMax).map(o => ligneRef(o.c, false)).join('') : '<p class="small">No card found. Tell us about it: add it to your library with a quick add, it will be identified and added to the catalogue.</p>';
  $('#kPlus').hidden = L.length <= kMax;
}
['#kRech', '#kCat', '#kFab', '#kAn', '#kRar'].forEach(s => $(s).addEventListener('input', () => { kMax = 40; renderCatalogue(); }));
$('#kPlus').onclick = () => { kMax += 40; renderCatalogue(); };
async function ouvrirRef(id) {
  indexer();
  const r = getRef(id); if (!r) return;
  const s = serieParId[r.serie_id] || {}, w = await suivi('carte', r.id), ex = (await tous('exemplaires')).filter(x => x.carte_ref === r.id && x.possede);
  const ok = affichable(r);
  const lic = s.licence_nba && !/vérifier/i.test(s.licence_nba) ? s.licence_nba + (s.licence_detail ? ' (' + s.licence_detail + ')' : '') : null;
  const sec = r.sectionIdx != null ? s.produit.sections[r.sectionIdx] : null, sport = !/pok|dragon|yu-gi|magic|one piece|lorcana/i.test(s.categorie || '');
  const faits = [['Set', s.nom], ['Year', s.saison], ['Maker', s.fabricant], ['Category', (refParId[r.id] || {}).cat], ['Section', sec && titre(sec.nom)], ['Number', r.numero && '#' + r.numero], [sport ? 'Player(s)' : 'Card', (r.joueurs || []).join(', ')],
    ['Team', r.equipe], ['Rookie', r.rc ? 'Yes' : null], ['Edition', (s.produit || {}).edition === 'Asian' ? 'Asian (Japanese, Korean, Chinese…)' : null], ['Printed as', r.variantes && r.variantes.length ? r.variantes.join(', ') : null], ['Rarity', r.rarete ? r.rarete + (r.niveau && r.niveau !== r.rarete ? ` (${r.niveau.toLowerCase()})` : '') : null], ['NBA licence', lic],
    ...(ok ? [['Print run', r.numerotation], ['Notes', r.note]] : [])].filter(([, v]) => v);
  const ou = sec && (r.src === 'topps' || (sec.boites || []).length) ? `<h2>Where to find it</h2>${sec.boites && sec.boites.length ? `<p>${sec.boites.map(esc).join(' · ')}</p>` : '<p class="small">Box types not known yet.</p>'}
    ${sec.paralleles && sec.paralleles.length ? `<h3>Parallels</h3><ul class="paral">${sec.paralleles.map(p => `<li><b>${esc(titre(p.nom))}</b>${p.rarete ? ` <span class="badge b-r${rangR(p.rarete)}">${esc(p.rarete)}</span>` : ''}<span class="small"> ${p.boites.map(esc).join(', ')}</span></li>`).join('')}</ul>` : ''}` : '';
  const joueurs = (r.joueurs || []).map(n => joueurParNom[norm(n)]).filter(Boolean);
  /* Names: one line per name, with every language printing it (only for cards whose name changes across languages). */
  const LANGUE = { en: 'English', fr: 'French', de: 'German', it: 'Italian', es: 'Spanish', pt: 'Portuguese', ja: 'Japanese', ko: 'Korean', 'zh-tw': 'Chinese (traditional)', 'zh-cn': 'Chinese (simplified)', th: 'Thai', id: 'Indonesian' };
  let nomsHtml = '';
  if (r.noms && Object.keys(r.noms).length) {
    const P = s.produit || {}, ordre = Object.keys(LANGUE), langs = (P.langues || []).filter(l => LANGUE[l]).sort((a, b) => ordre.indexOf(a) - ordre.indexOf(b)), parNom = new Map();
    const nomOf = new Map(); // "Hoopa-ex" and "Hoopa ex" are the same name: grouped under the first spelling met (English first)
    const ajout = (n, lib) => { const k = norm(n).replace(/\s/g, ''); if (!nomOf.has(k)) { nomOf.set(k, n); parNom.set(n, []); } parNom.get(nomOf.get(k)).push(lib); };
    const en = (r.joueurs || [])[0];
    if (!langs.includes('en')) ajout(en, 'English (international name)');
    for (const l of langs.length ? langs : ['en', ...Object.keys(r.noms)]) ajout(r.noms[l] || en, LANGUE[l] || l);
    for (const [l, n] of Object.entries(r.noms)) if (!langs.includes(l)) ajout(n, LANGUE[l] || l);
    if (parNom.size > 1) nomsHtml = `<h2>Names</h2><dl class="faits">${[...parNom].map(([n, L]) => `<dt>${esc(n)}</dt><dd>${esc(L.join(', '))}</dd>`).join('')}</dl>`;
  }
  const autres = catIndex.filter(x => x.c.id !== r.id && (x.c.joueurs || []).some(p => (r.joueurs || []).includes(p))).slice(0, 12);
  $('#refFiche').innerHTML = `<div class="tete"><button type="button" class="retour" data-retour>← Back</button></div>
   <h1>${esc((r.joueurs || []).join(', '))}</h1><p>${esc(libelleRef(r))}</p>
   <div class="faces"><figure><span class="vign" style="width:100%;height:auto;aspect-ratio:5/7">Photo to come</span></figure></div>
   <dl class="faits">${faits.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
   ${nomsHtml}
   ${joueurs.map(j => `<p class="small">${esc(j.nom)}: rookie season ${esc(j.rookie)}${j.carte_ref_texte ? ' · key rookie card: ' + esc(j.carte_ref_texte) : ''}.</p>`).join('')}
   ${ou}
   <h2>Market value</h2><p class="small">Not available yet.</p>
   <div class="barre"><button type="button" data-k="watch">${w ? 'Stop watching' : 'Watch (to buy)'}</button><button type="button" class="prim" data-k="ajout">Add to my cards</button></div>
   <p class="small ok" id="kMsg">${ex.length ? `You have ${ex.length} in your library.` : ''}</p>
   ${autres.length && sport ? `<h2>Other cards of ${esc((r.joueurs || [])[0])}</h2><div class="liste">${autres.map(o => ligneRef(o.c, false)).join('')}</div>` : ''}`;
  $('#refFiche').onclick = async e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    if (b.dataset.k === 'watch') { await suivre('carte', r.id, !w); rafraichir = true; await ouvrirRef(r.id); rafraichir = false; return; }
    if (b.dataset.k === 'ajout') {
      await DB.put({ id: uid('x'), cree: new Date().toISOString(), modifie: new Date().toISOString(), origine: 'catalogue', possede: true, carte_ref: r.id, ident: 'identified',
        champs: { categorie: s.categorie || 'Basketball', joueur: (r.joueurs || [])[0] || '', saison: s.saison || '', serie: s.nom || '', numero: r.numero || '', variante: '', tirage: '', notes: '', fabricant: s.fabricant || '' }, scans: [], photos: [], mini: [], officiel: null, prix_paye: '', lieu: '', valeur: null }, 'exemplaires');
      $('#kMsg').textContent = `Added to your library (${ex.length + 1}). Not certified until you scan it.`;
    }
  };
  onglet('ref', true);
}

/* ---------- Quick add ---------- */
const photosAjout = [null, null];
function viderAjout() { photosAjout[0] = photosAjout[1] = null; ['#aRecto', '#aVerso', '#aNom', '#aAn', '#aNum', '#aSerie', '#aVar'].forEach(s => $(s).value = ''); $('#aCat').value = (localStorage.getItem('categorie') || ''); $('#aApercu').innerHTML = ''; $('#aCands').innerHTML = ''; $('#aErr').textContent = ''; $('#aPoss').value = '1'; ajoutRef = null; }
async function reduire(file, max) {
  const bmp = await createImageBitmap(file); const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.86));
}
let ajoutRef = null;
[['#aRecto', 0], ['#aVerso', 1]].forEach(([s, i]) => $(s).addEventListener('change', async () => {
  const f = $(s).files[0]; if (!f) return;
  try { photosAjout[i] = await reduire(f, 1600); } catch (e) { $('#aErr').textContent = 'Could not read this photo.'; return; }
  $('#aApercu').innerHTML = photosAjout.map((b, k) => b ? `<figure><img alt="${k ? 'back' : 'front'}" src="${url(b)}"><figcaption>${k ? 'Back' : 'Front'}</figcaption></figure>` : '').join('');
}));
const candsAjout = () => {
  if (!indexer()) return;
  const q = [$('#aNom').value, $('#aAn').value, $('#aSerie').value, $('#aNum').value].join(' ');
  const L = norm($('#aNom').value).length >= 3 ? chercherCatalogue(q, 6) : [];
  $('#aCands').innerHTML = L.length ? `<p class="small">Is it one of these?</p>${L.map(o => `<button type="button" class="carte" data-pick="${esc(o.c.id)}" aria-pressed="${ajoutRef === o.c.id}"><span class="vign">catalogue</span><span><b>${esc((o.c.joueurs || []).join(', '))}</b><span class="sous">${esc(libelleRef(o.c))}</span></span><span>${ajoutRef === o.c.id ? '✓' : ''}</span></button>`).join('')}` : '';
};
['#aNom', '#aAn', '#aSerie', '#aNum'].forEach(s => $(s).addEventListener('input', candsAjout));
$('#aCands').addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (!b) return; ajoutRef = ajoutRef === b.dataset.pick ? null : b.dataset.pick; candsAjout(); });
$('#aOk').onclick = async () => {
  if (!photosAjout[0]) { $('#aErr').textContent = 'Take at least the front photo.'; return; }
  const g = s => $(s).value.trim(), r = ajoutRef && getRef(ajoutRef), s = r ? serieParId[r.serie_id] || {} : {};
  const champs = { categorie: g('#aCat') || (r ? s.categorie || 'Basketball' : ''), joueur: g('#aNom') || (r ? (r.joueurs || [])[0] : ''), saison: g('#aAn') || s.saison || '', serie: g('#aSerie') || s.nom || '', numero: g('#aNum') || (r ? r.numero : ''), variante: g('#aVar'), tirage: '', notes: '' };
  const ref = ajoutRef || trouverRef(champs);
  const minis = []; for (const b of photosAjout) minis.push(b ? await reduire(b, 300) : null);
  const x = { id: uid('x'), cree: new Date().toISOString(), modifie: new Date().toISOString(), origine: 'rapide', possede: $('#aPoss').value === '1', carte_ref: ref, ident: ref ? 'identified' : 'to_identify',
    champs, scans: [], photos: photosAjout.filter(Boolean), mini: minis.filter(Boolean), officiel: null, prix_paye: '', lieu: '', valeur: null };
  try { await DB.put(x, 'exemplaires'); } catch (e) { $('#aErr').textContent = 'Could not save on the phone: ' + (e.message || e); return; }
  if (!x.possede) await suivre('exemplaire', x.id, true);
  onglet('library');
};

/* ---------- Scan tab: certificate check, certifying an existing card ---------- */
async function bandeauCertif() {
  const b = $('#bandeauCertif'); if (!App.aCertifier) { b.hidden = true; return; }
  const x = await DB.get(App.aCertifier, 'exemplaires'); if (!x) { App.aCertifier = null; b.hidden = true; return; }
  b.hidden = false; b.innerHTML = `Certifying <b>${esc(nomEx(x) || 'your card')}</b>: the new scan will be attached to it. <button type="button" id="annulCertif" style="min-height:34px;padding:2px 10px;margin-left:6px">Cancel</button>`;
  $('#annulCertif').onclick = () => { App.aCertifier = null; bandeauCertif(); };
}
$('#btnVerif').onclick = async () => {
  const org = $('#cOrg').value, n = $('#cNum').value.trim(), out = $('#verifRes');
  if (!n) { out.textContent = 'Enter the certificate number.'; return; }
  if (org === 'app') {
    const s = await DB.get(n); const x = s && (await tous('exemplaires')).find(e => (e.scans || []).includes(n));
    out.innerHTML = s && noteScan(s) != null ? `Certificate found on this phone: ${esc(x ? nomEx(x) : 'card')}, grade ${esc(noteScan(s))}, scanned ${esc(String(s.cree).slice(0, 10))}.` : 'Not found on this phone. Online verification of our certificates comes with the online library.';
    return;
  }
  if (org === 'PSA') { out.innerHTML = `Opening the PSA certificate page in your browser.`; window.open('https://www.psacard.com/cert/' + encodeURIComponent(n), '_blank', 'noopener'); return; }
  out.textContent = `For ${org}, check the number on the company's website. Fake-slab checks come with the graded-card scan.`;
};

/* ---------- Account ---------- */
$('#catFichier').addEventListener('change', async () => {
  const f = $('#catFichier').files[0]; if (!f) return; const out = $('#catDonnees');
  try {
    const t = await f.text(), d = JSON.parse(t);
    if (!d.produits || !d.cartes) throw new Error('not a catalogue file');
    const src = String(d.source || 'topps').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await DB.put({ id: 'catalogue-' + src, json: t, charge: new Date().toISOString(), nom: f.name }, 'donnees');
    await chargerTopps(); indexer(); out.textContent = `Loaded: ${d.produits.length} sets, ${d.cartes.length.toLocaleString('en')} cards.`;
  } catch (e) { out.textContent = 'This file could not be loaded: ' + (e.message || e); }
});
async function renderCompte() {
  $('#catDonnees').textContent = FICHIERS.length ? 'Loaded on this phone: ' + FICHIERS.map(d => `${d.nom || (d.source === 'topps' ? 'Topps checklists' : d.source)}: ${d.produits.length} sets, ${d.cartes.length.toLocaleString('en')} cards (${String(d.charge || '').slice(0, 10)})`).join(' · ') + '. Load a newer file of the same kind to replace it.' : 'Extra checklists can be loaded from a file on this phone (kept on the phone only).';
  if (window.Capture) { Capture.renderListe(); $('#versionApp').textContent = 'App version ' + Capture.version; }
  try { const e = await navigator.storage.estimate(); $('#stockage').textContent = `Space used on this phone: ${(e.usage / 1048576).toFixed(0)} MB.`; } catch (e) {}
}

/* ---------- Called by the scan (capture.js) ---------- */
window.App = {
  aCertifier: null, onglet,
  async scanEnregistre(rec, exId) {
    indexer();
    let x = null; try { x = await creerDepuisScan(rec, exId, rec.champs.possede !== false); } catch (e) { console.error(e); }
    App.aCertifier = null;
    if (x) { onglet('library'); ouvrirEx(x.id); } else onglet('scan');
  },
  async preremplir(exId) {
    const x = await DB.get(exId, 'exemplaires'); if (!x) return;
    const m = { '#fCat': 'categorie', '#fJoueur': 'joueur', '#fSaison': 'saison', '#fSerie': 'serie', '#fNumero': 'numero', '#fVariante': 'variante' };
    for (const [id, k] of Object.entries(m)) if (x.champs[k] && !$(id).value) $(id).value = x.champs[k];
    $('#fStatut').value = x.possede ? 'In my cards' : 'Watchlist (not mine)';
  },
  trouverRef, indexer
};
document.addEventListener('DOMContentLoaded', async () => {
  const debut = () => { let t = 'scan'; try { t = localStorage.getItem('onglet') || 'scan'; } catch (e) {} onglet(['library', 'catalogue', 'scan', 'learn'].includes(t) ? t : 'scan'); };
  await chargerTopps();
  for (let i = 0; i < 20 && !indexer(); i++) await new Promise(r => setTimeout(r, 150));
  try { await migrer(); } catch (e) { console.error(e); }
  debut();
});
})();
