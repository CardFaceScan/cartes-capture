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
/* League or competition of a sports card: chosen by the user, else read from the set name, else the sport's main league */
const ligueSerie = (cat, se) => { if (!se || !window.Ligues || !Ligues.de(cat).length) return ''; if (se.lg === undefined || se.lgCat !== cat) { se.lg = Ligues.detecter(cat, [se.libelle, se.nom].join(' ')) || Ligues.defaut(cat) || ''; se.lgCat = cat; } return se.lg; };
const setEx = c => [c.marque && !String(c.serie || '').toLowerCase().startsWith(String(c.marque).toLowerCase()) ? c.marque : '', c.serie, c.insert].filter(Boolean).join(' ');
const ligueEx = x => { const c = x.champs || {}; if (c.ligue) return c.ligue; if (!window.Ligues || !Ligues.de(c.categorie).length) return ''; const r = x.carte_ref && getRef(x.carte_ref), se = r && serieParId[r.serie_id]; return (se && ligueSerie(c.categorie, se)) || Ligues.detecter(c.categorie, c.serie) || Ligues.defaut(c.categorie) || ''; };
/* the League field under a Category field: shown for sports that have leagues, kept when still valid */
function majLigue(selCat, selLigue, bloc) {
  const cat = $(selCat).value, el = $(selLigue), v = el.value, L = window.Ligues ? Ligues.de(cat) : [];
  const lab = $(bloc).querySelector('label'); if (lab) lab.textContent = /^(Combat|Other) sports$/.test(cat) ? 'Sport' : selLigue === '#bLigue' ? 'League' : 'League / competition';
  $(bloc).hidden = !L.length; if (!L.length) { el.innerHTML = ''; el.dataset.cat = ''; return; }
  if (el.dataset.cat !== cat) { el.innerHTML = Ligues.options(cat, v); el.dataset.cat = cat; el.value = L.some(l => l.nom === v) ? v : ''; }
}
/* propose a league (in orange) from the set name, else from the text read on the card */
function suggererLigue(selCat, selLigue, bloc, serie, texte) {
  majLigue(selCat, selLigue, bloc); const el = $(selLigue), cat = $(selCat).value;
  if (!window.Ligues || !Ligues.de(cat).length || (el.value && !el.classList.contains('suggere'))) return false;
  const l = Ligues.detecter(cat, serie) || Ligues.detecter(cat, texte, { carte: true }); if (!l) return false;
  el.value = l; el.classList.add('suggere'); el.addEventListener('change', () => el.classList.remove('suggere'), { once: true }); return true;
}
const CAT = () => (window.Capture ? Capture.cat() : { cartes: [], series: [], joueurs: [] });
let serieParId = {}, joueurParNom = {}, catIndex = [], refParId = {}, FICHIERS = [], indexe = 0, prodParId = {};
/* Catalogue files (Topps checklists, Pokémon, Magic, Yu-Gi-Oh!, Lorcana…): loaded from a file on the phone (Account), kept in IndexedDB under 'catalogue-<source>'. Not published with the app.
   They hold several hundred thousand cards, so they stay in their compact form (one array per card). Card objects are only built for the cards shown. */
async function chargerTopps() {
  try {
    const L = (await DB.tout('donnees')).filter(o => String(o.id).startsWith('catalogue-') && o.json);
    FICHIERS = L.map(o => { const d = JSON.parse(o.json); d.source = d.source || o.id.slice(10); d.charge = o.charge; return d; });
    indexe = 0;
  } catch (e) { console.error(e); }
}
let libere = false;
// player names of the loaded sports lists, kept (small) when the lists are freed during a scan: used to read the name on a card
let nomsSport = null;
function nomsJoueurs() {
  if (nomsSport && (libere || !FICHIERS.length)) return nomsSport;
  // [name, teams] pairs: the team printed on the card tells apart players with similar names
  const S = new Map(), aj = (n, eq) => { n = String(n || '').trim(); if (n.length < 5 || !/\s/.test(n)) return; const e = S.get(n) || new Set(); if (eq) e.add(String(eq)); S.set(n, e); };
  for (const F of FICHIERS) { if (/pok|magic|yu-gi|lorcana|seiya|dragonball/i.test(F.source || '')) continue; for (const r of F.cartes) if (r[3]) { const ps = String(r[3]).split(/\s*\/\s*/), es = String(r[4] || '').split(/\s*\/\s*/); ps.forEach((p, i) => aj(p, es[i] || es[0])); } }
  for (const j of CAT().joueurs || []) aj(j.nom, j.equipe);
  nomsSport = [...S].map(([n, e]) => [n, [...e].join(' / ')]); return nomsSport;
}
function liberer() { if (!FICHIERS.length) return; nomsJoueurs(); FICHIERS = []; prodParId = {}; indexe = 0; libere = true; } // during a scan (memory)
async function rechargerSiLibere() { if (!libere) return false; libere = false; await chargerTopps(); indexer(); return true; }
const nbFichiers = () => FICHIERS.reduce((n, d) => n + d.cartes.length, 0);
/* Maker shown and filtered = the publishing company, not the brand or the product line (Hoops is Fleer/SkyBox, Bowman is Topps…). */
const FAB_SOCIETE = { 'Bowman Gum': 'Topps', 'Bowman': 'Topps', 'Fleer': 'Fleer/SkyBox', 'SkyBox': 'Fleer/SkyBox', 'NBA Hoops (Fleer/SkyBox)': 'Fleer/SkyBox', 'Donruss': 'Panini', 'Prizm': 'Panini',
  'Nike': 'Other', 'Interlake / Chicago Bulls': 'Other', 'Prism / Jewel': 'Other', 'J. Merchante (Espagne)': 'Other', 'Marketcom': 'Other', 'Kenner': 'Other', 'Time Inc.': 'Other' };
const societe = f => f ? FAB_SOCIETE[f] || f : '';
/* Rarity tier from the odds and print runs noted on the reference cards (same tiers as the Topps lists: packs needed for one card). */
const palierPaquets = n => n <= 10 ? 'Common' : n <= 100 ? 'Uncommon' : n <= 1000 ? 'Rare' : n <= 10000 ? 'Very rare' : 'Ultra rare';
function rareteNote(note) {
  const t = String(note || ''), o = t.match(/1\s*:\s*([\d\s'’.,]+)/), num = t.match(/\/\s*(\d+)/);
  if (o) { const n = parseInt(o[1].replace(/[\s'’.,]/g, ''), 10); if (n) return palierPaquets(n); }
  if (num) { const n = +num[1]; return n <= 10 ? 'Ultra rare' : n <= 99 ? 'Very rare' : n <= 999 ? 'Rare' : 'Uncommon'; }
  if (/1 par paquet|1 per pack/i.test(t)) return 'Uncommon';
  return 'Common';
}
function indexer() {
  const C = CAT(); if (!C.cartes || !C.cartes.length) return false;
  const cle = C.cartes.length + nbFichiers() + ':' + FICHIERS.length; if (indexe === cle && catIndex.length) return true;
  serieParId = Object.fromEntries(C.series.map(s => [s.id, s]));
  joueurParNom = Object.fromEntries(C.joueurs.map(j => [norm(j.nom), j]));
  /* Built-in catalogue (small): one entry object per card, as before. */
  catIndex = C.cartes.map(c0 => { const s = serieParId[c0.serie_id] || {}, niv = rareteNote(c0.note), c = c0.rarete ? c0 : { ...c0, rarete: niv, niveau: niv }; return { c, s, cat: c.categorie || s.categorie || 'Basketball', fab: societe(s.fabricant), niv: c.niveau || niv, an: parseInt(s.saison, 10) || null, txt: norm([s.libelle, s.nom, s.fabricant, c.id.replace(/-+/g, ' '), c.numero && '#' + c.numero, c.numero, ...(c.joueurs || [])].join(' ')) }; });
  refParId = Object.fromEntries(catIndex.map(x => [x.c.id, x]));
  prodParId = {};
  for (const F of FICHIERS) {
    if (F.cartes.some((r, i) => i && r[0] < F.cartes[i - 1][0])) F.cartes.sort((x, y) => x[0] - y[0]); // rows grouped by set
    F.produits.forEach(p => { const m = window.Ligues && Ligues.migrer(p.categorie); if (m) p.categorie = m[0]; }); // older sport categories, now grouped
    F.P = F.produits.map((p, pi) => { const se = { id: p.id, nom: p.nom, libelle: p.nom, saison: p.saison, fabricant: p.fabricant, categorie: p.categorie, produit: p }; serieParId[p.id] = se; prodParId[p.id] = { F, pi }; return se; });
    F.ptxt = F.produits.map(p => norm([p.nom, p.saison, p.annee, ...Object.values(p.noms || {}), p.code, p.categorie, p.fabricant, ...(p.sections || []).flatMap(sc => [sc.nom, sc.rarete])].join(' ')));
    F.ntxt = (F.noms || []).map(o => norm(Object.values(o || {}).join(' ')));
    F.rtxt = (F.raretes || []).map(r => norm(r.nom));
    F.debut = new Array(F.produits.length + 1).fill(-1);
    F.txt = F.cartes.map(([pi, si, n, nom, eq, rc], i) => { if (F.debut[pi] < 0) F.debut[pi] = i; return norm([n, '#' + n, nom, eq, rc ? 'rookie rc' : ''].join(' ')); });
    F.numIdx = null;
  }
  indexe = cle;
  return true;
}
/* Card object for row i of file F (built on demand). */
function entree(F, i) {
  const [pi, si, n, nom, eq, rc, ri, vm, ni] = F.cartes[i], se = F.P[pi], sec = se.produit.sections[si], ra = ri != null && F.raretes ? F.raretes[ri] : null;
  /* Rarity: official name when the file has one per card (Pokémon, Magic…), else the section tier (Topps). niveau = common scale for the filter. */
  const rarete = ra ? ra.nom || null : sec.rarete || null, niveau = ra ? ra.niveau || null : sec.rarete || null;
  const noms = ni != null && F.noms ? F.noms[ni] : null, variantes = vm && F.variantes ? F.variantes.filter((v, k) => vm & (1 << k)) : null;
  const c = { id: `${se.id}:${si}:${n}`, serie_id: se.id, numero: n, joueurs: [nom], equipe: eq, rc: !!rc, section: sec.nom, sectionIdx: si, src: F.source, rarete, niveau, noms, variantes };
  return { c, s: se, cat: se.categorie, fab: societe(se.fabricant), an: se.produit.annee, niv: niveau };
}
const nivRang = (F, i) => { const r = F.cartes[i], ra = r[6] != null && F.raretes ? F.raretes[r[6]] : null; return ra ? ra.niveau : F.produits[r[0]].sections[r[1]].rarete; };
function getEntree(id) {
  if (refParId[id]) return refParId[id];
  const k = String(id).indexOf(':'); if (k < 0) return null;
  const pp = prodParId[id.slice(0, k)]; if (!pp) return null;
  const { F, pi } = pp, rest = id.slice(k + 1), k2 = rest.indexOf(':'), si = +rest.slice(0, k2), n = rest.slice(k2 + 1);
  for (let i = F.debut[pi]; i >= 0 && i < F.cartes.length && F.cartes[i][0] === pi; i++) if (F.cartes[i][1] === si && String(F.cartes[i][2]) === n) return entree(F, i);
  return null;
}
const getRef = id => (getEntree(id) || {}).c || null;
const libelleRef = r => { const s = serieParId[r.serie_id] || {}; return `${s.libelle || r.serie_id}${r.numero ? ' #' + r.numero : ''}`; };
/* Content supplied for training only (guides) is never shown: such cards show their identification only. */
const affichable = r => !r.source || !/jamais affich|never shown|entraînement/i.test(r.source);
/* Search: every word must appear in the card (number, name, names in other languages, rarity) or in its set (names, code, maker, sections). */
function chercherCatalogue(q, n = 30, filtreP = null) {
  const t = norm(q).split(' ').filter(Boolean); if (!t.length) return [];
  const out = catIndex.filter(x => t.every(m => x.txt.includes(m)) && (!filtreP || filtreP(x))).slice(0, n);
  for (const F of FICHIERS) {
    if (out.length >= n) break;
    const reste = F.ptxt.map(pt => t.filter(m => !pt.includes(m))); // words still to find in the card itself, per set
    for (let i = 0; i < F.cartes.length && out.length < n; i++) {
      const r = F.cartes[i], R = reste[r[0]];
      if (R.length && !R.every(m => F.txt[i].includes(m) || (r[8] != null && F.ntxt[r[8]] && F.ntxt[r[8]].includes(m)) || (r[6] != null && F.rtxt[r[6]] && F.rtxt[r[6]].includes(m)))) continue;
      const x = entree(F, i); if (!filtreP || filtreP(x)) out.push(x);
    }
  }
  return out;
}
/* Match a card from its fields (after a scan or a quick add). One clear match only.
   Number "098/182" → number 98 + set size 182 (used to pick the set). Names are compared in every language the catalogue knows (c.noms). */
const LOCALE_YGO = /^([A-Za-z0-9]+)-(EN|FR|DE|IT|SP|PT|JP|KR|AE|TC|SC|E|F|G|D|I|S|P|A|K|C|J)?(\d+)$/i;
const numCle = v => { let t = String(v || '').trim().replace(/^#/, ''); const y = t.match(LOCALE_YGO); if (y) t = `${y[1]}-${+y[3]}`; const m = t.split('/'); const n = norm(m[0]).replace(/\s/g, ''); return { n: /^\d+$/.test(n) ? String(+n) : n, total: m[1] ? norm(m[1]).replace(/^[a-z]+/, '').replace(/^0+/, '') : '' }; };
function parNumero(num) { // all cards with this number (index built on first use)
  const L = catIndex.filter(x => numCle(x.c.numero).n === num);
  for (const F of FICHIERS) {
    if (!F.numIdx) { F.numIdx = new Map(); F.cartes.forEach((r, i) => { const k = numCle(r[2]).n; const a = F.numIdx.get(k); if (a) a.push(i); else F.numIdx.set(k, [i]); }); }
    for (const i of F.numIdx.get(num) || []) L.push(entree(F, i));
  }
  return L;
}
function trouverRef(ch) {
  if (!ch) return null;
  const j = norm(ch.joueur).replace(/\s/g, ''), { n: num, total } = numCle(ch.numero), an = (String(ch.saison || '').match(/\d{4}/) || [])[0];
  if (!j || !num) return null;
  const nomOk = c => [...(c.joueurs || []), ...Object.values(c.noms || {})].some(p => norm(p).replace(/\s/g, '') === j);
  let L = parNumero(num).filter(x => nomOk(x.c));
  if (an) { const L2 = L.filter(x => String(x.s.saison || '').startsWith(an) || x.an === +an); if (L2.length) L = L2; }
  if (L.length > 1 && total) { const L2 = L.filter(x => { const p = x.s.produit || {}; return String(p.total_imprime || '') === total || (p.sections || []).some(sc => String(sc.total || '') === total); }); if (L2.length) L = L2; }
  const loc = (String(ch.numero || '').trim().match(LOCALE_YGO) || [])[2];
  if (L.length > 1 && loc) { const asie = /^(JP|KR|TC|SC|J|K|C)$/i.test(loc); const L2 = L.filter(x => ((x.s.produit || {}).edition === 'Asian') === asie); if (L2.length) L = L2; }
  if (L.length > 1 && ch.serie) { const sr = norm(ch.serie); const L2 = L.filter(x => { const t = norm([x.s.nom, (x.s.produit || {}).code].join(' ')); return sr && (t.includes(sr) || sr.split(' ').every(m => t.includes(m))); }); if (L2.length) L = L2; }
  return L.length === 1 ? L[0].c.id : null;
}

/* ---------- Typing a name: cards from the catalogues are suggested; picking one fills the other fields ---------- */
function brancherSuggestions(inp, o) {
  if (!inp || inp.dataset.sugg) return; inp.dataset.sugg = '1'; inp.removeAttribute('list');
  const box = document.createElement('div'); box.className = 'sugg'; box.hidden = true; box.setAttribute('role', 'listbox'); inp.insertAdjacentElement('afterend', box);
  let tick = 0, L = [];
  const desc = x => { const c = x.c, se = x.s || {}; return [se.saison, se.nom || se.libelle, c.numero && '#' + c.numero, c.variante || c.section].filter(Boolean).join(' · '); };
  const nomDe = x => (x.c.joueurs || [])[0] || x.c.nom || '';
  async function maj() {
    const q = inp.value.trim(), t = ++tick; if (o.change) o.change();
    if (q.length < 2) { box.hidden = true; return; }
    try { const cat = o.categorie && o.categorie(); if (cat) await assurerCategorie(cat); } catch (e) {}
    if (t !== tick) return; indexer();
    const cat = o.categorie && o.categorie(), num = o.numero ? numCle(o.numero()).n : '', an = o.saison ? (String(o.saison()).match(/\d{4}/) || [])[0] : '';
    let R = chercherCatalogue(q, 200, x => !cat || (x.cat || (x.s || {}).categorie || '') === cat || (x.s || {}).categorie === cat);
    R = R.filter(x => { const n = norm(nomDe(x)); return norm(q).split(' ').every(m => n.includes(m)) || Object.values(x.c.noms || {}).some(v => norm(q).split(' ').every(m => norm(v).includes(m))); });
    const F1 = R.filter(x => (!num || numCle(x.c.numero).n === num) && (!an || String((x.s || {}).saison || '').startsWith(an)));
    if (F1.length) R = F1;
    L = R.slice(0, 8);
    const noms = [...new Set(R.map(nomDe))].slice(0, 3);
    if (!L.length) {
      const nq = norm(q).split(' '); let P = []; try { P = [...new Set((nomsJoueurs() || []).map(p => Array.isArray(p) ? p[0] : p).filter(n => { const k = norm(n); return nq.every(m => k.includes(m)); }))].slice(0, 5); } catch (e) {}
      box.innerHTML = (P.length ? `<div class="suggNoms">${P.map(n => `<button type="button" data-nom="${esc(n)}" data-seul="1">${esc(n)}</button>`).join('')}</div>` : '') + `<p class="small">${cat ? 'No card with this name in the catalogue on this phone.' : 'Choose the category above to search its catalogue.'} You can save it as it is.</p>`; box.hidden = false; return; }
    box.innerHTML = (noms.length > 1 ? `<div class="suggNoms">${noms.map(n => `<button type="button" data-nom="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : '') + L.map((x, i) => `<button type="button" class="suggCarte" data-i="${i}" role="option"><b>${esc(nomDe(x))}</b><span>${esc(desc(x))}</span></button>`).join('');
    box.hidden = false;
  }
  inp.addEventListener('input', () => { clearTimeout(inp._t); inp._t = setTimeout(maj, 180); });
  inp.addEventListener('focus', () => { if (inp.value.trim().length >= 2) maj(); });
  inp.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 250));
  box.addEventListener('pointerdown', e => e.preventDefault()); // keep the keyboard open while choosing
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.nom) { inp.value = b.dataset.nom; if (b.dataset.seul) { box.hidden = true; if (o.change) o.change(); } else maj(); return; }
    const x = L[+b.dataset.i]; if (!x) return; const se = x.s || {};
    o.remplir({ id: x.c.id, joueur: nomDe(x), numero: x.c.numero || '', saison: se.saison || '', serie: se.nom || se.libelle || '', categorie: se.categorie || x.cat || '' });
    box.hidden = true; inp.blur();
  });
}

/* ---------- Navigation ---------- */
let pile = []; // sub-screens history (copy, catalogue card, quick add, account)
const ONGLETS = { library: '#biblio', market: '#catalogue', catalogue: '#catalogue', scan: '#accueil', learn: '#learn', compte: '#compte', games: '#games', jeu: '#jeu', certif: '#certificat', vente: '#vente', copie: '#copie', ref: '#refFiche', ajout: '#ajout', guidescan: '#guideScan', joueur: '#joueurFiche', set: '#setFiche', sorties: '#sortiesFiche', groupe: '#groupeFiche', plans: '#plans', kit: '#kit' };
let rafraichir = false;
function onglet(t, empiler) {
  if (qrFlux && t !== 'scan') qrArret();
  if (t === 'facturation') { onglet('compte', empiler); setTimeout(() => { const f = $('#facturation'); if (f) f.scrollIntoView(); }, 150); return; }
  if (!ONGLETS[t]) t = 'scan';
  if (t === 'catalogue') t = 'market'; // the catalogue is now searched from the Market tab
  if (empiler) { const cur = document.querySelector('.onglet:not([hidden])'); if (cur && !(cur.dataset.onglet === t && rafraichir)) pile.push(cur.dataset.onglet); } else if (['library', 'market', 'scan', 'learn', 'games'].includes(t)) pile = [];
  document.querySelectorAll('.onglet').forEach(e => e.hidden = e !== $(ONGLETS[t]));
  $('#vue').hidden = true; $('#fiche').hidden = true;
  const racine = t === 'guidescan' ? 'scan' : ['copie', 'ref', 'ajout', 'compte', 'certif', 'jeu', 'vente', 'joueur', 'set', 'sorties', 'groupe', 'plans', 'kit'].includes(t) ? (pile.find(x => ['library', 'market', 'scan', 'learn', 'games'].includes(x)) || 'library') : t;
  document.querySelectorAll('#tabs [data-tab]').forEach(b => { if (b.dataset.tab === racine) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if (libere && ['library', 'market', 'ref', 'copie', 'compte'].includes(t)) { rechargerSiLibere().then(() => onglet(t)); return; }
  if (t === 'learn') renderStats();
  if (t === 'library') renderBiblio(); if (t === 'market') { renderCatalogue(); renderSortiesBloc(); } if (t === 'compte') renderCompte(); if (t === 'plans' && window.Offre) Offre.renderPlans($('#plans')); if (t === 'kit' && window.Kit) Kit.renderKit($('#kit')); if (t === 'scan') { bandeauCertif(); bandeauPaiement(); if (window.Capture) Capture.renderListe(); }
  try { localStorage.setItem('onglet', ['library', 'market', 'scan', 'learn', 'games'].includes(t) ? t : racine); } catch (e) {}
  scrollTo(0, 0);
}
function retour() { const p = pile.pop(); onglet(p || 'scan'); }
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
const enAttente = s => !!(window.Offre && Offre.enAttente(s));
const certifie = (x, sc) => !!(x.dernier_scan && sc[x.dernier_scan] && sc[x.dernier_scan].type === 'carte' && !sc[x.dernier_scan].incomplet && !enAttente(sc[x.dernier_scan]) && noteScan(sc[x.dernier_scan]) != null);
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
  const ref = (ch.ref && getRef(ch.ref) ? ch.ref : null) || (s.lecture && s.lecture.carteId) || await trouverRefAuto(ch);
  const champs = { categorie: ch.categorie || '', joueur: ch.joueur || '', saison: ch.saison || '', marque: ch.marque || '', serie: ch.serie || '', insert: ch.insert || '', equipe: ch.equipe || '', langue: ch.langue || '', numero: ch.numero || '', variante: ch.variante || '', tirage: ch.tirage || '', notes: ch.notes || '' };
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

/* Hearts of the cards already in the watchlist. */
async function marquerSuivis(box) {
  const ids = new Set((await tous('suivis')).filter(w => w.cible_type === 'carte').map(w => w.cible_id));
  box.querySelectorAll('[data-suivre]').forEach(h => { const on = ids.has(h.dataset.suivre); h.classList.toggle('on', on); h.setAttribute('aria-label', on ? 'Remove from watchlist' : 'Add to watchlist'); });
}
/* ---------- Market listings ----------
   One place where listing sources plug in (eBay API, affiliate partners…). Each listing:
   { source, titre, prix, devise, etat: 'raw' | 'graded', note, fin (ISO date), url }. Listings come and go: they are never stored;
   the card itself stays in the watchlist even when a listing ends. No source yet. */
const SOURCES_ANNONCES = [];
async function annoncesPour(ref, filtres = {}) {
  let L = [];
  for (const s of SOURCES_ANNONCES) { try { L.push(...await s.chercher(ref, filtres)); } catch (e) { console.error(e); } }
  if (filtres.etat) L = L.filter(x => x.etat === filtres.etat);
  if (filtres.prixMax) L = L.filter(x => x.prix <= filtres.prixMax);
  return L.sort(filtres.tri === 'prix' ? (a, b) => a.prix - b.prix : filtres.tri === 'fin' ? (a, b) => String(a.fin).localeCompare(String(b.fin)) : () => 0);
}
function blocAnnonces(id) { return `<h2>For sale now</h2><div class="annonces" id="${id}"><p class="small">Looking for listings…</p></div>`; }
async function remplirAnnonces(id, ref) {
  const L = ref ? await annoncesPour(ref, { etat: $('#mEtat') ? $('#mEtat').value : '', prixMax: +($('#mPrix') ? $('#mPrix').value : 0) || 0, tri: $('#mTri') ? $('#mTri').value : '' }) : [];
  const box = document.getElementById(id); if (!box) return;
  box.innerHTML = L.length ? L.map(x => `<a class="ligne panel" href="${esc(x.url)}" target="_blank" rel="noopener sponsored"><div><b>${esc(x.prix)} ${esc(x.devise || '')}</b><span>${esc(x.titre)} · ${esc(x.source)}${x.note ? ' · ' + esc(x.note) : ''}</span></div></a>`).join('')
    : '<p class="vide">No listing to show yet: listing sources are coming soon. Listings change all the time; the card stays in your watchlist even when a sale ends.</p>';
}

/* ---------- Library ---------- */
let bVue = 'mine', bStatut = '';
async function renderBiblio() {
  libererUrls();
  const { ex, su, sc } = await charger();
  const manque = [...new Set([...ex.map(x => x.carte_ref), ...su.map(w => w.cible_id)].map(sourceDeRef).filter(s => s && !FICHIERS.some(d => d.source === s)))];
  if (manque.length) { Promise.all(manque.map(assurerCatalogue)).then(r => { if (r.some(Boolean) && !$('#biblio').hidden) renderBiblio(); }); }
  const watched = new Set(su.filter(w => w.cible_type === 'exemplaire').map(w => w.cible_id));
  const mine = ex.filter(x => x.possede);
  $('#nbMine').textContent = mine.length ? `· ${mine.length}` : ''; $('#nbWatch').textContent = su.length ? `· ${su.length}` : '';
  { // key figures of the library
    const certs = mine.filter(x => certifie(x, sc)), notes = certs.map(x => noteScan(sc[x.dernier_scan])).filter(v => v != null), best = notes.length ? Math.max(...notes) : null;
    $('#bStats').innerHTML = `<div><b>${mine.length}</b><span>${mine.length === 1 ? 'card' : 'cards'}</span></div><div class="c2"><b>${certs.length}</b><span>certified</span></div><div class="c3"><b>${best == null ? '–' : esc(best)}</b><span>best grade</span></div>`;
  }
  const cats = [...new Set(ex.map(x => x.champs.categorie).filter(Boolean))].sort();
  const cv = $('#bCat').value; $('#bCat').innerHTML = '<option value="">All</option>' + cats.map(c => `<option>${esc(c)}</option>`).join(''); $('#bCat').value = cats.includes(cv) ? cv : '';
  $('#bStatut').hidden = bVue !== 'mine'; $('#biblio .recherche').hidden = bVue === 'binders'; $('#bFiltresBloc').hidden = bVue === 'binders' || $('#bFiltres').getAttribute('aria-expanded') !== 'true';
  if (bVue === 'binders') return renderClasseurs(mine);
  const fabEx = x => (x.carte_ref && (serieParId[(getRef(x.carte_ref) || {}).serie_id] || {}).fabricant) || x.champs.fabricant || '';
  const fabs = [...new Set(ex.map(fabEx).filter(Boolean))].sort(); const fv = $('#bFab').value;
  $('#bFab').innerHTML = '<option value="">All</option>' + fabs.map(c => `<option>${esc(c)}</option>`).join(''); $('#bFab').value = fabs.includes(fv) ? fv : '';
  { const c0 = $('#bCat').value, lg = c0 && window.Ligues && Ligues.de(c0).length ? [...new Set(ex.filter(x => x.champs.categorie === c0).map(ligueEx).filter(Boolean))].sort() : [], lv = $('#bLigue').value;
    $('#bLigueBloc').hidden = lg.length < 2; $('#bLigue').innerHTML = '<option value="">All</option>' + lg.map(c => `<option>${esc(c)}</option>`).join(''); $('#bLigue').value = lg.includes(lv) ? lv : ''; }
  const q = norm($('#bRech').value), cat = $('#bCat').value, fab = $('#bFab').value, tri = $('#bTri').value, lig = $('#bLigueBloc').hidden ? '' : $('#bLigue').value;
  let L;
  if (bVue === 'mine') {
    L = mine.map(x => ({ x, s: sc[x.dernier_scan], cert: certifie(x, sc) }));
    const nMin = parseFloat($('#bNote').value) || 0;
    if (bClasseur) L = L.filter(o => (o.x.classeurs || []).includes(bClasseur));
    L = L.filter(o => (!bTypes.size || (() => { const t = typesEx(o.x, o.s); return [...bTypes].every(k => t[k]); })()) && (!nMin || (o.cert && (noteScan(o.s) ?? 0) >= nMin)) && (!cat || o.x.champs.categorie === cat) && (!lig || ligueEx(o.x) === lig) && (!fab || fabEx(o.x) === fab)
      && (!bStatut || (bStatut === 'certified' ? o.cert : bStatut === 'not_certified' ? !o.cert : o.x.ident === 'to_identify'))
      && (!q || norm([nomEx(o.x), o.x.champs.serie, o.x.champs.saison, o.x.champs.numero, o.x.carte_ref && libelleRef(getRef(o.x.carte_ref) || {})].join(' ')).includes(q)));
    L.sort(tri === 'annee' ? (a, b) => (parseInt(b.x.champs.saison, 10) || 0) - (parseInt(a.x.champs.saison, 10) || 0) : tri === 'note' ? (a, b) => (noteScan(b.s) ?? -1) - (noteScan(a.s) ?? -1) : tri === 'nom' ? (a, b) => nomEx(a.x).localeCompare(nomEx(b.x)) : (a, b) => String(b.x.modifie || b.x.cree).localeCompare(String(a.x.modifie || a.x.cree)));
    const G = grouper(L); L = G;
    $('#bListe').innerHTML = (bClasseur ? `<p class="filtreClasseur">Binder: <b>${esc(bClasseur)}</b> <button type="button" id="bClasseurOff" class="petit">Show all</button></p>` : '') + (L.length ? L.map(o => ligneEx(o.x, o.s, o.cert, watched.has(o.x.id), o.n, o.cle)).join('')
      : `<p class="small">${mine.length ? (bClasseur ? 'No card in this binder yet: add cards from their page (Details).' : 'No card matches.') : 'No card yet. Add one with “Add a card”, from the Market, or with a 360 Scan.'}</p>`);
  } else {
    const C = CAT(), exPar = Object.fromEntries(ex.map(x => [x.id, x]));
    L = su.map(w => w.cible_type === 'exemplaire' ? { w, x: exPar[w.cible_id] } : { w, r: C.cartes.find(c => c.id === w.cible_id) }).filter(o => o.x || o.r);
    L = L.filter(o => !q || norm(o.x ? [nomEx(o.x), o.x.champs.serie, o.x.champs.saison] : [libelleRef(o.r), ...(o.r.joueurs || [])]).includes(q));
    L.sort((a, b) => String(b.w.cree).localeCompare(String(a.w.cree)));
    $('#bListe').innerHTML = L.length ? L.map(o => o.x ? ligneEx(o.x, sc[o.x.dernier_scan], certifie(o.x, sc), true) : ligneRef(o.r, true)).join('')
      : '<p class="small">Nothing watched yet. Find a card in the Market and tap the heart (a card you want to buy), or tap “Add to watchlist” on one of your cards (to follow its value and the listings).</p>';
  }
}
/* Card types for the filters: what the owner ticked in Details wins; otherwise guessed from the catalogue and the set, section and variant names. */
/* A card from the player's rookie season counts as a rookie card (the player list gives the season). */
const rookieSaison = r => { if (!r) return false; const se = serieParId[r.serie_id] || {}; return (r.joueurs || []).some(n => { const j = joueurParNom[norm(n)]; return j && j.rookie && se.saison && String(se.saison).startsWith(String(j.rookie).slice(0, 4)); }); };
function typesEx(x, s) {
  const r = x.carte_ref && getRef(x.carte_ref), m = x.types || {};
  const t = norm([r && r.section, r && (r.variantes || []).join(' '), x.champs.variante, x.champs.serie].join(' '));
  const devine = { rc: !!(r && r.rc) || rookieSaison(r) || /\brc\b|rookie/.test(t), auto: /auto|signature|signed/.test(t) || !!(s && /auto/.test(s.a_noter || '')),
    relic: /patch|relic|memorabilia|jersey|material|swatch/.test(t), num: /\/ ?\d+|numbered|serial/.test(t),
    parallel: /parallel|refractor|holo|foil|shimmer|wave|mojo|cracked ice|silver|gold|red|blue|green|orange|purple/.test(norm(x.champs.variante || r && (r.variantes || []).join(' ') || '')) };
  const o = {}; for (const k of Object.keys(devine)) o[k] = m[k] != null ? !!m[k] : devine[k];
  o.trade = !!x.echange; return o;
}
const TYPES_LIB = [['rc', 'Rookie'], ['auto', 'Auto'], ['relic', 'Patch / relic'], ['num', 'Numbered'], ['parallel', 'Parallel'], ['trade', 'Open to trade']];
let bTypes = new Set();
/* Copies of the same catalogue card make one line: the best graded copy represents them. */
const etatCopie = (x, s, cert) => x.officiel ? `${x.officiel.organisme} ${x.officiel.note}` : cert || enAttente(s) ? `SPG ${noteScan(s)}` : 'Raw';
function grouper(L) {
  const m = new Map();
  for (const o of L) { const k = o.x.carte_ref || o.x.id; if (!m.has(k)) m.set(k, []); m.get(k).push(o); }
  const rang = o => (o.x.officiel ? 100 + (parseFloat(o.x.officiel.note) || 0) : 0) + (o.cert ? 10 + (noteScan(o.s) || 0) : 0);
  return [...m].map(([cle, os]) => { const best = [...os].sort((p, q) => rang(q) - rang(p))[0]; return { ...best, n: os.length, cle, copies: os }; });
}
function ligneEx(x, s, cert, watched, n = 1, cle = null) {
  const att = enAttente(s), r = x.carte_ref && getRef(x.carte_ref), g = cert || att ? noteScan(s) : null;
  const sous = [String(x.champs.serie || '').startsWith(x.champs.saison) ? '' : x.champs.saison, setEx(x.champs), x.champs.numero && '#' + x.champs.numero].filter(Boolean).join(' ') || (r ? libelleRef(r) : x.champs.categorie);
  const badges = (cert ? '<span class="badge b-cert">Certified</span>' : att ? `<span class="badge b-lock">${esc(Offre.NIVEAUX[s.paiement.niveau].nom)} · to unlock</span>` : '<span class="badge b-noncert">Not certified</span>')
    + (x.ident === 'to_identify' ? '<span class="badge b-ident">To identify</span>' : '') + (x.officiel ? `<span class="badge b-graded">${esc(x.officiel.organisme)} ${esc(x.officiel.note)}</span>` : '')
    + (watched ? '<span class="badge b-watch">Watched</span>' : '') + (!x.possede ? '<span class="badge b-noncert">Not mine</span>' : '');
  const img = (s && s.mini && s.mini[0]) || (x.mini && x.mini[0]);
  return `<button type="button" class="carte" ${n > 1 ? `data-groupe="${esc(cle)}"` : `data-ex="${esc(x.id)}"`}>${vign(img, nomEx(x))}${n > 1 ? `<span class="qte" aria-label="${n} copies">×${n}</span>` : ''}<span><b>${esc(nomEx(x) || (r ? (r.joueurs || []).join(', ') : ''))}</b><span class="sous">${esc(sous)}</span><br>${badges}</span>${g != null ? `<span class="note" aria-label="Grade ${esc(g)}">${esc(g)}</span>` : '<span class="note vide" aria-label="No grade">–</span>'}</button>`;
}
function ligneRef(r, watched) {
  const sec = r.sectionIdx != null ? (serieParId[r.serie_id] || {}).produit.sections[r.sectionIdx] : null;
  return `<button type="button" class="carte" data-ref="${esc(r.id)}"><span class="vign">card</span><span><b>${esc((r.joueurs || []).join(', '))}</b><span class="sous">${esc(libelleRef(r))}${sec ? ' · ' + esc(titre(sec.nom)) : ''}</span><br>${r.rc ? '<span class="badge b-ident">RC</span>' : ''}${r.rarete && r.niveau !== 'Common' ? `<span class="badge b-r${rangR(r.niveau)}">${esc(r.rarete)}</span>` : ''}</span><span class="suivre${watched ? ' on' : ''}" data-suivre="${esc(r.id)}" role="button" aria-label="${watched ? 'Remove from watchlist' : 'Add to watchlist'}"><svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg></span></button>`;
}
$('#bVue').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; bVue = b.dataset.v; document.querySelectorAll('#bVue [data-v]').forEach(x => x.setAttribute('aria-pressed', x === b)); renderBiblio(); });
$('#bStatut').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; bStatut = b.dataset.s; document.querySelectorAll('#bStatut [data-s]').forEach(x => x.setAttribute('aria-pressed', x === b)); renderBiblio(); });
['#bRech', '#bCat', '#bLigue', '#bFab', '#bTri', '#bNote'].forEach(s => $(s).addEventListener('input', () => renderBiblio()));
$('#bType').innerHTML = TYPES_LIB.map(([k, l]) => `<button type="button" data-t="${k}" aria-pressed="false">${l}</button>`).join('');
$('#bType').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; const on = !bTypes.has(b.dataset.t); on ? bTypes.add(b.dataset.t) : bTypes.delete(b.dataset.t); b.setAttribute('aria-pressed', on); renderBiblio(); });
$('#btnAjout').onclick = () => { $('#menuAjout').hidden = !$('#menuAjout').hidden; };
$('#menuAjout').addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return; $('#menuAjout').hidden = true;
  if (b.dataset.a === 'rapide') { viderAjout(); onglet('ajout', true); }
  if (b.dataset.a === 'catalogue') { onglet('market'); setTimeout(() => $('#kRech').focus(), 50); }
  if (b.dataset.a === 'scan') { App.aCertifier = null; onglet('scan'); }
});
document.addEventListener('click', e => {
  const x = e.target.closest('[data-ex]'); if (x && !e.target.closest('#copie [data-action]')) return ouvrirEx(x.dataset.ex);
  const h = e.target.closest('[data-suivre]');
  if (h) { e.preventDefault(); const on = !h.classList.contains('on'); suivre('carte', h.dataset.suivre, on).then(() => { h.classList.toggle('on', on); h.setAttribute('aria-label', on ? 'Remove from watchlist' : 'Add to watchlist'); if (!$('#biblio').hidden) renderBiblio(); }); return; }
  const r = e.target.closest('[data-ref]'); if (r) return ouvrirRef(r.dataset.ref);
});

/* ---------- One of my cards ---------- */
async function ouvrirEx(id) {
  const x = await DB.get(id, 'exemplaires'); if (!x) return;
  if (x.champs.categorie && /\//.test(x.champs.numero || '')) { try { if (await assurerCategorie(x.champs.categorie)) indexer(); } catch (e) {} } // suggestions by number need that catalogue
  const s = x.dernier_scan ? await DB.get(x.dernier_scan) : null, sc = s ? { [s.id]: s } : {}, cert = certifie(x, sc), w = await suivi('exemplaire', x.id);
  const r = x.carte_ref && getRef(x.carte_ref);
  libererUrls();
  const N = (s && s.notes) || {}, ann = (s && s.annotes) || {};
  const photos = s && s.images ? s.images.map((b, i) => `<figure><img alt="${esc(s.faces[i])}" src="${url(ann[s.faces[i]] || b)}"><figcaption>${i ? 'Back' : 'Front'}</figcaption></figure>`).join('')
    : (x.photos || []).map((b, i) => `<figure><img alt="${i ? 'back' : 'front'}" src="${url(b)}"><figcaption>${i ? 'Back' : 'Front'} (quick photo)</figcaption></figure>`).join('');
  const att = enAttente(s);
  const sousN = att ? Offre.bandeau(s) + `<div class="verrou"><div class="globale"><b>${esc(noteScan(s))}</b><span>Overall grade</span><small>Scan of ${esc(String(s.cree).slice(0, 10))} · detailed report locked</small></div><div class="notes">${['Centering', 'Corners', 'Edges', 'Surface', 'Grade'].map(l => `<div><b>0.0</b><span>${l}</span></div>`).join('')}</div><ol class="defauts"><li>Defect details</li><li>Defect details</li></ol></div>`
    : cert ? `<div class="globale"><b>${esc(noteScan(s))}</b><span>Certified grade · our scale</span><small>Scan of ${esc(String(s.cree).slice(0, 10))}${N.bgs != null ? ' · BGS style ≈ ' + esc(N.bgs) : ''}${N.psa ? ' · PSA style ≈ ' + esc(N.psa.note) : ''}</small></div>
    <div class="notes">${[['Centering', N.centrage], ['Corners', N.coins], ['Edges', N.bords], ['Surface', N.surface]].map(([l, v]) => `<div><b>${v == null ? '—' : esc(v)}</b><span>${l}</span></div>`).join('')}<div><b>${esc(noteScan(s))}</b><span>Grade</span></div></div>` + (s.signature ? `<p class="small">Autograph: grade coming soon (${s.signature.photos.length} photos kept with the scan). Authenticity: can't tell yet.</p>` : '')
    + (N.defauts && N.defauts.length ? `<ol class="defauts">${N.defauts.map(d => `<li class="${d.grave ? 'grave' : ''}"><b>${d.face === 'recto' ? 'F' : 'B'}${d.numero ?? ''}</b> ${esc(d.texte)}</li>`).join('')}</ol>` : '')
    : `<p class="alerte">Not certified: ${x.origine === 'rapide' ? 'quick photos are not detailed enough to grade the card.' : x.origine === 'catalogue' ? 'added from the Market, without photos.' : s && s.a_noter === 'auto' ? 'autograph scan only, the autograph grade is coming soon.' : s && s.notes && s.notes.speciale ? 'special card (' + esc(s.notes.speciale) + '), no overall grade could be measured.' : 'the scan was not complete enough for an overall grade.'} Use “Certify this card” for a full guided scan.</p>`;
  const v = k => esc(x.champs[k] || '');
  $('#copie').innerHTML = `<div class="tete"><button type="button" class="retour rond" data-retour aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button></div>
   <h1>${esc(nomEx(x) || (r ? (r.joueurs || []).join(', ') : 'Card'))}</h1>
   <p>${cert ? '<span class="badge b-cert">Certified</span>' : att ? '<span class="badge b-lock">Report to unlock</span>' : '<span class="badge b-noncert">Not certified</span>'}${x.ident === 'to_identify' ? '<span class="badge b-ident">To identify</span>' : ''}${x.officiel ? `<span class="badge b-graded">${esc(x.officiel.organisme)} ${esc(x.officiel.note)}</span>` : ''}${!x.possede ? '<span class="badge b-noncert">Not mine</span>' : ''}</p>
   ${vue3d(s, x)}
   ${sousN}
   <details class="photosPlates"><summary>Flat photos</summary><div class="faces">${photos}</div></details>
   <p>${r ? `Card: <a href="#" data-ref="${esc(r.id)}" style="color:var(--ink)">${esc(libelleRef(r))}</a>` : '<span class="small wait">Not identified yet: we will identify it. You can also search it below.</span>'}</p>
   ${(x.champs.joueur || r) ? `<div class="lignes" style="margin:10px 0">${x.champs.joueur ? `<button type="button" class="ligne" data-joueur="${esc(x.champs.joueur)}"><div><b>All cards of ${esc(x.champs.joueur)}</b><span>Every set and year, with what you have</span></div><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>` : ''}${r ? `<button type="button" class="ligne" data-set="${esc(r.serie_id)}"><div><b>${esc((serieParId[r.serie_id] || {}).libelle || 'This set')}</b><span>See the whole set and what is missing</span></div><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>` : ''}</div>` : ''}
   ${r ? '<p class="small"><button type="button" class="lien" id="xChanger">Wrong card? Change it</button></p><div id="xChangerBloc" hidden>' + candidatsNumero(x.champs.numero) + '<input id="xRech" type="search" placeholder="Or find it (name, set, number)"><div id="xCands"></div></div>' : ''}
   ${r ? '' : candidatsNumero(x.champs.numero)}
   ${r ? '' : '<input id="xRech" type="search" placeholder="Find this card (player, set, year)"><div id="xCands"></div>'}
   <div class="barre" style="display:grid">${cert ? '<button type="button" class="prim" data-action="rapportPdf">Detailed report (PDF)</button><button type="button" data-action="certificat">Certificate</button>' : ''}<button type="button" class="${cert ? '' : 'prim'}" data-action="certifier">${cert ? 'Scan again' : 'Certify this card'}</button>${x.scans && x.scans.length ? '<button type="button" data-action="exportScan">Export scan files (.zip)</button>' : ''}<button type="button" data-action="watch">${w ? 'Remove from watchlist' : 'Add to watchlist'}</button>${x.possede ? '<button type="button" data-action="vendre">Sell this card</button>' : ''}</div>
   ${w || !x.possede ? blocAnnonces('exAnnonces') : ''}
   <h2>Details</h2>
   <form id="xForm" autocomplete="off">
    <label for="xCat">Category</label><select id="xCat">${$('#aCat').innerHTML}</select>
    <div id="xLigueBloc" hidden><label for="xLigue">League / competition</label><select id="xLigue"></select></div>
    <label for="xNom">Player or character</label><input id="xNom" list="dlJoueurs" value="${v('joueur')}">
    <div class="g2"><div><label for="xAn">Season / year</label><input id="xAn" value="${v('saison')}"></div><div><label for="xNum">Number</label><input id="xNum" value="${v('numero')}"></div></div>
    <div class="g2"><div><label for="xMarque">Maker</label><input id="xMarque" value="${v('marque')}" placeholder="e.g. Panini"></div><div><label for="xSerie">Set</label><input id="xSerie" list="dlSeries" value="${v('serie')}" placeholder="e.g. Phoenix"></div></div>
    <div class="g2"><div><label for="xInsert">Insert set or rarity</label><input id="xInsert" value="${v('insert')}" placeholder="empty = base"></div><div><label for="xEquipe">Team</label><input id="xEquipe" value="${v('equipe')}"></div></div>
    <div class="g2"><div><label for="xVar">Parallel / finish</label><input id="xVar" value="${v('variante')}"></div><div><label for="xPrix">Paid / asking price</label><input id="xPrix" value="${esc(x.prix_paye || '')}"></div></div>
    <fieldset class="types"><legend>Type</legend>${TYPES_LIB.filter(([k]) => k !== 'trade').map(([k, l]) => `<label><input type="checkbox" data-xt="${k}"${typesEx(x, s)[k] ? ' checked' : ''}> ${l}</label>`).join('')}</fieldset>
    <fieldset class="types"><legend>Binders</legend>${[...new Set([...classeursVides(), ...(await tous('exemplaires')).flatMap(e => e.classeurs || [])])].sort().map(c => `<label><input type="checkbox" data-xc="${esc(c)}"${(x.classeurs || []).includes(c) ? ' checked' : ''}> ${esc(c)}</label>`).join('')}<input id="xNouveauClasseur" maxlength="40" placeholder="New binder" aria-label="New binder" style="flex:1 1 140px;margin:0"></fieldset>
    <label class="ligneCoche"><input type="checkbox" id="xEchange"${x.echange ? ' checked' : ''}> <span><b>Open to trade</b><br><span class="small">Shown to other collectors once public collections are available. You stay in charge of any trade.</span></span></label>
    <label for="xPoss">This card is</label><select id="xPoss"><option value="1">In my cards</option><option value="0">Watchlist (not mine)</option></select>
    <label for="xNotes">Notes</label><textarea id="xNotes">${v('notes')}</textarea>
    <p class="small">Market value: not available yet.</p>
    <div class="barre"><button type="submit" class="prim">Save</button><button type="button" data-action="suppr">Remove from library</button></div>
   </form>`;
  $('#xCat').value = x.champs.categorie || ''; $('#xPoss').value = x.possede ? '1' : '0';
  majLigue('#xCat', '#xLigue', '#xLigueBloc'); $('#xLigue').value = ligueEx(x) || ''; $('#xCat').onchange = () => majLigue('#xCat', '#xLigue', '#xLigueBloc');
  const C = $('#copie');
  C.onclick = async e => {
    const a = e.target.closest('[data-action]'); if (!a) return;
    if (a.dataset.action === 'watch') { await suivre('exemplaire', x.id, !w); rafraichir = true; await ouvrirEx(x.id); rafraichir = false; return; }
    if (a.dataset.action === 'certificat') return ouvrirCertificat(x, s, r);
    if (a.dataset.action === 'rapportPdf') return pdf('rapport', a, s, x);
    if (a.dataset.action === 'exportScan') { const t = a.textContent; a.disabled = true; a.textContent = 'Preparing the file…';
      try { await Capture.exporter(true, x.scans.slice(-1)); } catch (er) { alert('Export failed: ' + (er && er.message || er)); } finally { a.disabled = false; a.textContent = t; } return; }
    if (a.dataset.action === 'vendre') return ouvrirVente(x, s, r, cert);
    if (a.dataset.action === 'certifier') { App.aCertifier = x.id; if (x.champs.categorie) { try { localStorage.setItem('categorie', x.champs.categorie); } catch (er) {} $('#hCat').value = x.champs.categorie; } return onglet('scan'); }
    if (a.dataset.action === 'lier') { x.carte_ref = a.dataset.id; x.ident = 'identified'; const rr = getRef(a.dataset.id), ss = serieParId[rr.serie_id] || {};
      /* the chosen card wins over what was read (a wrong reading must not stay) */
      x.champs.joueur = (rr.joueurs || [])[0] || x.champs.joueur || ''; x.champs.numero = rr.numero || x.champs.numero || ''; x.champs.saison = ss.saison || x.champs.saison || ''; x.champs.serie = ss.nom || x.champs.serie || '';
      x.champs.categorie = ss.categorie || x.champs.categorie || 'Basketball'; x.champs.ligue = ''; await DB.put(x, 'exemplaires'); rafraichir = true; await ouvrirEx(x.id); rafraichir = false; return; }
    if (a.dataset.action === 'suppr') {
      if (a.dataset.ok !== '1') { a.dataset.ok = '1'; a.textContent = 'Confirm: remove (its scans stay in Account → Transfer)'; return; }
      await suivre('exemplaire', x.id, false); await DB.suppr(x.id, 'exemplaires'); return retour();
    }
  };
  if ($('#xChanger')) $('#xChanger').onclick = () => { $('#xChangerBloc').hidden = false; $('#xChanger').hidden = true; $('#xRech').focus(); };
  const xr = $('#xRech'); if (xr) xr.oninput = () => { $('#xCands').innerHTML = chercherCatalogue(xr.value, 8).map(o => `<button type="button" class="carte" data-action="lier" data-id="${esc(o.c.id)}"><span class="vign">catalogue</span><span><b>${esc((o.c.joueurs || []).join(', '))}</b><span class="sous">${esc(libelleRef(o.c))}</span></span><span>Link</span></button>`).join(''); };
  let refChoisie = null;
  brancherSuggestions($('#xNom'), { categorie: () => $('#xCat') ? $('#xCat').value : '', numero: () => $('#xNum').value, saison: () => $('#xAn').value, change: () => { refChoisie = null; },
    remplir: r => { $('#xNom').value = r.joueur; $('#xNum').value = r.numero; $('#xAn').value = r.saison; $('#xSerie').value = r.serie; if (r.categorie && $('#xCat') && [...$('#xCat').options].some(o => o.value === r.categorie)) $('#xCat').value = r.categorie; refChoisie = r.id; } });
  $('#xForm').onsubmit = async e => {
    e.preventDefault(); const g = id => $(id).value.trim();
    Object.assign(x.champs, { ligue: $('#xLigueBloc').hidden ? '' : g('#xLigue'), categorie: g('#xCat'), joueur: g('#xNom'), saison: g('#xAn'), numero: g('#xNum'), marque: g('#xMarque'), serie: g('#xSerie'), insert: g('#xInsert'), equipe: g('#xEquipe'), variante: g('#xVar'), notes: g('#xNotes') });
    x.prix_paye = g('#xPrix'); x.possede = $('#xPoss').value === '1'; x.modifie = new Date().toISOString();
    { const dev = typesEx({ ...x, types: {} }, s), t = {}; document.querySelectorAll('#xForm [data-xt]').forEach(c => { if (c.checked !== dev[c.dataset.xt]) t[c.dataset.xt] = c.checked; }); x.types = t; x.echange = $('#xEchange').checked;
      const cl = [...document.querySelectorAll('#xForm [data-xc]')].filter(c => c.checked).map(c => c.dataset.xc), nv = $('#xNouveauClasseur').value.trim(); if (nv) { cl.push(nv); garderClasseurs([...classeursVides(), nv]); } x.classeurs = [...new Set(cl)]; }
    if (refChoisie) { x.carte_ref = refChoisie; x.ident = 'identified'; }
    if (!x.carte_ref) { const ref = await trouverRefAuto(x.champs); if (ref) { x.carte_ref = ref; x.ident = 'identified'; } }
    await DB.put(x, 'exemplaires'); if (!x.possede) await suivre('exemplaire', x.id, true);
    retour();
  };
  onglet('copie', true);
  initVue3d();
  if (w || !x.possede) remplirAnnonces('exAnnonces', r);
}

/* ---------- Catalogue ---------- */
const titre = t => t && (t !== String(t).toUpperCase() || /^[A-Z]{1,4}★?$/.test(String(t))) ? String(t) : String(t || '').toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase()).replace(/\b(Rc|Ssp|Sp|Fdi|Mlb|Nfl|Nba|Ufc|Wwe|Mls|Ii|Iii|Iv|Uefa|Gpk)\b/g, m => m.toUpperCase());
const rangR = r => ({ 'Common': 1, 'Uncommon': 2, 'Rare': 3, 'Very rare': 4, 'Ultra rare': 5, 'Hit': 4 }[r] || 0);
let kMax = 40;
function renderCatalogue() {
  if (!indexer()) { $('#kListe').innerHTML = '<p class="small">Loading the catalogue…</p>'; setTimeout(renderCatalogue, 400); return; }
  const NOMF = { '#kLigue': 'League', '#kCat': 'Category', '#kFab': 'Maker', '#kAn': 'Year', '#kRar': 'Rarity' };
  const remplir = (sel, vals, lib = v => v) => { const v0 = $(sel).value; $(sel).innerHTML = `<option value="">${NOMF[sel] || 'All'}</option>` + vals.map(v => `<option value="${esc(v)}">${esc(lib(v))}</option>`).join(''); $(sel).value = vals.map(String).includes(v0) ? v0 : ''; };
  const prods = FICHIERS.flatMap(F => F.produits);
  if ($('#kCat').dataset.cle !== String(indexe)) {
    remplir('#kCat', [...new Set([...catIndex.map(x => x.cat), ...prods.map(p => p.categorie), ...(LISTE_CAT || []).map(c => c.categorie)])].filter(Boolean).sort());
    $('#kCat').dataset.cle = String(indexe); $('#kFab').dataset.cle = '';
  }
  { // maker, year and rarity lists: only what exists in the chosen category
    const c0 = $('#kCat').value, cle = indexe + '|' + c0;
    if ($('#kFab').dataset.cle !== cle) {
      const dans = c => !c0 || c === c0, ci = catIndex.filter(x => dans(x.cat)), pr = FICHIERS.flatMap(F => F.produits.filter(p => dans(p.categorie)).map(p => ({ p, F })));
      remplir('#kFab', [...new Set([...ci.map(x => x.fab), ...pr.map(o => societe(o.p.fabricant))].filter(Boolean))].sort((a, b) => (a === 'Other') - (b === 'Other') || a.localeCompare(b)));
      const nivs = new Set([...ci.map(x => x.niv), ...pr.flatMap(({ p }) => p.sections.flatMap(sc => [sc.rarete, ...(sc.paralleles || []).map(x => x.rarete)]))]);
      FICHIERS.filter(F => F.raretes && F.produits.some(p => dans(p.categorie))).forEach(F => F.raretes.forEach(r => nivs.add(r.niveau)));
      remplir('#kRar', ['Common', 'Uncommon', 'Rare', 'Very rare', 'Ultra rare', 'Hit'].filter(n => nivs.has(n)));
      remplir('#kAn', [...new Set([...ci.map(x => x.an), ...pr.map(o => o.p.annee)].filter(Boolean))].sort((a, b) => b - a));
      $('#kFab').dataset.cle = cle;
      const lgs = c0 && window.Ligues && Ligues.de(c0).length ? [...new Set([...ci.map(x => ligueSerie(c0, x.s)), ...pr.map(o => ligueSerie(c0, serieParId[o.p.id]))].filter(Boolean))].sort() : [];
      remplir('#kLigue', lgs); $('#kLigue').hidden = lgs.length < 2; if (lgs.length < 2) $('#kLigue').value = '';
    }
  }
  const nSeries = new Set(catIndex.map(x => x.c.serie_id)).size + prods.length;
  $('#catInfo').textContent = 'Find a card, see who sells it, add it to your watchlist.';
  if (!LISTE_CAT) { listeCatalogues().then(() => { $('#kCat').dataset.cle = ''; renderCatalogue(); }); }
  const catVoulue = $('#kCat').value;
  if (SOURCE_CAT[catVoulue] && !FICHIERS.some(d => d.source === SOURCE_CAT[catVoulue])) {
    $('#kListe').innerHTML = `<p class="small">Getting the ${esc(catVoulue)} catalogue…</p>`; $('#kPlus').hidden = true;
    assurerCategorie(catVoulue).then(ok => { if (ok) renderCatalogue(); else $('#kListe').innerHTML = '<p class="small">This catalogue comes when the phone is online.</p>'; }); return;
  }
  const q = $('#kRech').value, cat = $('#kCat').value, fab = $('#kFab').value, an = +$('#kAn').value || 0, rar = $('#kRar').value, lig = $('#kLigue').hidden ? '' : $('#kLigue').value;
  const okP = (c, f, a, se) => (!cat || c === cat) && (!fab || societe(f) === fab) && (!an || a === an) && (!lig || ligueSerie(c, se) === lig);
  let L;
  if (q.trim()) {
    L = chercherCatalogue(q, 3000, x => okP(x.cat, x.fab, x.an, x.s) && (!rar || x.niv === rar));
    L = L.map((x, i) => [x, i]).sort((a, b) => (b[0].an || 0) - (a[0].an || 0) || String(a[0].s.libelle).localeCompare(String(b[0].s.libelle)) || a[1] - b[1]).map(y => y[0]);
  } else {
    /* No search: sets newest first, cards in order, stop as soon as the page is full. */
    const groupes = [];
    const base = catIndex.filter(x => okP(x.cat, x.fab, x.an, x.s) && (!rar || x.niv === rar));
    const parS = new Map(); base.forEach(x => { if (!parS.has(x.c.serie_id)) parS.set(x.c.serie_id, []); parS.get(x.c.serie_id).push(x); });
    for (const [, xs] of parS) groupes.push({ an: xs[0].an || 0, lib: String(xs[0].s.libelle || ''), liste: () => xs });
    for (const F of FICHIERS) F.produits.forEach((p, pi) => { if (okP(p.categorie, p.fabricant, p.annee, serieParId[p.id]) && F.debut[pi] >= 0) groupes.push({ an: p.annee || 0, lib: p.nom, liste: lim => { const o = []; for (let i = F.debut[pi]; i < F.cartes.length && F.cartes[i][0] === pi && o.length < lim; i++) if (!rar || nivRang(F, i) === rar) o.push(entree(F, i)); return o; } }); });
    groupes.sort((a, b) => b.an - a.an || a.lib.localeCompare(b.lib));
    L = [];
    for (const g of groupes) { if (L.length > kMax) break; L.push(...g.liste(kMax + 1 - L.length)); }
  }
  if (!L.length && q.trim() && (LISTE_CAT || []).some(c => !FICHIERS.some(d => d.source === c.source))) {
    $('#kListe').innerHTML = '<p class="small">Looking in the other game catalogues…</p>';
    assurerTous().then(n => { if (n) renderCatalogue(); else $('#kListe').innerHTML = '<p class="small">No card found.</p>'; }); return;
  }
  { // players and characters whose name matches the search: one line each, opens their page
    const mots = norm(q).split(' ').filter(Boolean), cpt = new Map();
    if (mots.length) for (const o of L) for (const p of o.c.joueurs || []) { const k = cleNom(p); if (k && mots.every(m => k.includes(m))) { const e = cpt.get(k) || { nom: k === norm(String(p).split(/,|\(/)[0]) ? String(p).split(/,|\(/)[0].trim() : k.replace(/\b\p{L}/gu, c => c.toUpperCase()), n: 0 }; e.n++; cpt.set(k, e); } }
    const J = [...cpt.values()].sort((x, y) => y.n - x.n).slice(0, 3);
    $('#kJoueurs').innerHTML = J.length ? `<h2>Players & characters</h2><div class="lignes">${J.map(j => `<button type="button" class="ligne" data-joueur="${esc(j.nom)}"><div><b>${esc(j.nom)}</b><span>All their cards, every set and year</span></div><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`).join('')}</div><h2>Cards</h2>` : '';
  }
  $('#kListe').innerHTML = L.length ? L.slice(0, kMax).map(o => ligneRef(o.c, false)).join('') : '<p class="small">No card found. Tell us about it: add it to your library with a quick add, it will be identified and added to the catalogue.</p>';
  $('#kPlus').hidden = L.length <= kMax;
  marquerSuivis($('#kListe'));
}
['#kRech', '#kCat', '#kLigue', '#kFab', '#kAn', '#kRar', '#mEtat', '#mPrix', '#mTri'].forEach(s => $(s).addEventListener('input', () => { kMax = 40; renderCatalogue(); }));
$('#kPlus').onclick = () => { kMax += 40; renderCatalogue(); };
async function ouvrirRef(id) {
  indexer();
  const r = getRef(id); if (!r) return;
  const s = serieParId[r.serie_id] || {}, w = await suivi('carte', r.id), ex = (await tous('exemplaires')).filter(x => x.carte_ref === r.id && x.possede);
  const ok = affichable(r);
  const lic = s.licence_nba && !/vérifier/i.test(s.licence_nba) ? (s.licence_nba + (s.licence_detail ? ' (' + s.licence_detail + ')' : '')).replace(/exclusivité/gi, 'exclusive') : null;
  const sec = r.sectionIdx != null ? s.produit.sections[r.sectionIdx] : null, sport = !(window.Capture && Capture.TCG.includes(s.categorie)) && !/pok|yu-gi|magic/i.test(s.categorie || '');
  const faits = [['Set', s.nom], ['Year', s.saison], ['Maker', s.fabricant], ['Category', (getEntree(r.id) || {}).cat], ['Section', sec && titre(sec.nom)], ['Number', r.numero && '#' + r.numero], [sport ? 'Player(s)' : 'Card', (r.joueurs || []).join(', ')],
    ['Team', r.equipe], ['Rookie', r.rc ? 'Yes' : null], ['Edition', (s.produit || {}).edition === 'Asian' ? 'Asian (Japanese, Korean, Chinese…)' : null], ['Printed as', r.variantes && r.variantes.length ? r.variantes.join(', ') : null], ['Rarity', r.rarete ? r.rarete + (r.niveau && r.niveau !== r.rarete ? ` (${r.niveau.toLowerCase()})` : '') : null], ['NBA licence', lic],
    ...(ok ? [['Print run', r.numerotation], ['Notes', r.note]] : [])].filter(([, v]) => v);
  const ou = sec && (r.src === 'topps' || (sec.boites || []).length) ? `<h2>Where to find it</h2>${sec.boites && sec.boites.length ? `<p>${sec.boites.map(esc).join(' · ')}</p>` : '<p class="small">Box types not known yet.</p>'}
    ${sec.paralleles && sec.paralleles.length ? `<h3>Parallels</h3><ul class="paral">${sec.paralleles.map(p => `<li><b>${esc(titre(p.nom))}</b>${p.rarete ? ` <span class="badge b-r${rangR(p.rarete)}">${esc(p.rarete)}</span>` : ''}<span class="small"> ${p.boites.map(esc).join(', ')}</span></li>`).join('')}</ul>` : ''}` : '';
  const joueurs = (r.joueurs || []).map(n => joueurParNom[norm(n)]).filter(Boolean);
  /* Names: one line per name, with every language printing it (only for cards whose name changes across languages). */
  const LANGUE = { en: 'English', fr: 'French', de: 'German', it: 'Italian', es: 'Spanish', pt: 'Portuguese', ja: 'Japanese', ko: 'Korean', 'zh-tw': 'Chinese (traditional)', 'zh-cn': 'Chinese (simplified)', th: 'Thai', id: 'Indonesian' , zh: 'Chinese', ru: 'Russian' };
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
  $('#refFiche').innerHTML = `<div class="tete"><button type="button" class="retour rond" data-retour aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button></div>
   <h1>${esc((r.joueurs || []).join(', '))}</h1><p>${esc(libelleRef(r))}</p>
   <div class="faces" id="refPhotos"><figure><span class="vign" style="width:100%;height:auto;aspect-ratio:5/7">Photo to come</span></figure></div>
   <dl class="faits">${faits.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
   ${nomsHtml}
   ${joueurs.map(j => `<p class="small">${esc(j.nom)}: rookie season ${esc(j.rookie)}${j.carte_ref_texte ? ' · key rookie card: ' + esc(j.carte_ref_texte) : ''}.</p>`).join('')}
   ${ou}
   ${blocAnnonces('refAnnonces')}
   <h2>Collectors who own it</h2>
   <div class="lignes">${ex.length ? `<button type="button" class="ligne" ${ex.length > 1 ? `data-groupe="${esc(r.id)}"` : `data-ex="${esc(ex[0].id)}"`}><div><b>You</b><span>${ex.length} ${ex.length === 1 ? 'copy' : 'copies'}</span></div><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>` : ''}
    <div class="ligne"><div><b>Other collectors <span class="bientot">· coming soon</span></b><span>With public collections: who owns this card, and a way to contact those open to trade it.</span></div></div></div>
   <h2>Market value</h2><p class="small">Not available yet.</p>
   <div class="barre"><button type="button" data-k="watch">${w ? 'Remove from watchlist' : 'Add to watchlist'}</button><button type="button" class="${ex.length ? '' : 'prim'}" data-k="ajout">${ex.length ? 'Add another copy' : 'Add to my cards'}</button></div>
   <p class="small ok" id="kMsg">${ex.length ? `You have ${ex.length === 1 ? 'this card' : ex.length + ' copies'} in your library.` : ''}</p>
   <div class="lignes" style="margin-top:14px">${(r.joueurs || []).slice(0, 2).map(p => `<button type="button" class="ligne" data-joueur="${esc(String(p).split(/,|\(/)[0].trim())}"><div><b>All cards of ${esc(String(p).split(/,|\(/)[0].trim())}</b><span>Every set and year, with what you have</span></div><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`).join('')}
    <button type="button" class="ligne" data-set="${esc(r.serie_id)}"><div><b>${esc(s.libelle || s.nom || 'This set')}</b><span id="refSetProg">See the whole set and what is missing</span></div><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button></div>`;
  possessions().then(P => { const L = cartesSet(r.serie_id), n = L.filter(x => P.mien.has(x.c.id)).length, z = $('#refSetProg'); if (z && L.length) z.textContent = `You have ${n} / ${L.length} cards of this set`; });
  $('#refFiche').onclick = async e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    if (b.dataset.k === 'watch') { await suivre('carte', r.id, !w); rafraichir = true; await ouvrirRef(r.id); rafraichir = false; return; }
    if (b.dataset.k === 'ajout') {
      await DB.put({ id: uid('x'), cree: new Date().toISOString(), modifie: new Date().toISOString(), origine: 'catalogue', possede: true, carte_ref: r.id, ident: 'identified',
        champs: { categorie: s.categorie || 'Basketball', joueur: (r.joueurs || [])[0] || '', saison: s.saison || '', serie: s.nom || '', numero: r.numero || '', variante: '', tirage: '', notes: '', fabricant: s.fabricant || '' }, scans: [], photos: [], mini: [], officiel: null, prix_paye: '', lieu: '', valeur: null }, 'exemplaires');
      rafraichir = true; await ouvrirRef(r.id); rafraichir = false; $('#kMsg').textContent = ex.length ? `Copy added: you now have ${ex.length + 1}. They show as one line in your Library.` : 'Added to your library. Not certified until you scan it.'; return;
    }
  };
  onglet('ref', true);
  remplirAnnonces('refAnnonces', r);
  photoPerso(r.id).then(p => { if (!p || !$('#refPhotos')) return; $('#refPhotos').innerHTML = `<figure><img alt="Front" src="${url(p.recto)}"><figcaption>Front · your photo</figcaption></figure>${p.verso ? `<figure><img alt="Back" src="${url(p.verso)}"><figcaption>Back · your photo</figcaption></figure>` : ''}`; });
}

/* ---------- Quick add ---------- */
const photosAjout = [null, null];
function viderAjout() { photosAjout[0] = photosAjout[1] = null; ['#aRecto', '#aVerso', '#aNom', '#aAn', '#aNum', '#aSerie', '#aVar'].forEach(s => $(s).value = ''); $('#aCat').value = (localStorage.getItem('categorie') || ''); $('#aLigue').value = ''; $('#aLigue').dataset.cat = ''; $('#aLigue').classList.remove('suggere'); majLigue('#aCat', '#aLigue', '#aLigueBloc'); $('#aApercu').innerHTML = ''; $('#aCands').innerHTML = ''; $('#aErr').textContent = ''; $('#aInfo').textContent = ''; $('#aLecture').innerHTML = ''; jetonAjout++;
  document.querySelectorAll('#ajout .suggere').forEach(e => e.classList.remove('suggere'));
  [0, 1].forEach(k => { const p = $('#aPv' + k); if (p && p.dataset.vide) p.innerHTML = p.dataset.vide; p && p.closest('.photoBtn').classList.remove('pris'); }); $('#aPoss').value = '1'; ajoutRef = null; }
async function reduire(file, max) {
  const bmp = await createImageBitmap(file); const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.86));
}
let ajoutRef = null, jetonAjout = 0;
[['#aRecto', 0], ['#aVerso', 1]].forEach(([s, i]) => $(s).addEventListener('change', async () => {
  const f = $(s).files[0]; if (!f) return;
  try { photosAjout[i] = await reduire(f, 1600); } catch (e) { $('#aErr').textContent = 'Could not read this photo.'; return; }
  $('#aErr').textContent = '';
  const p = $('#aPv' + i); if (!p.dataset.vide) p.dataset.vide = p.innerHTML;
  p.innerHTML = `<img alt="${i ? 'Back' : 'Front'} photo" src="${url(photosAjout[i])}">`; p.closest('.photoBtn').classList.add('pris');
  $(s).value = ''; // the same photo can be chosen again
  identifierAjout();
}));
/* Quick add: the card is found in the photo, straightened, then read and compared like at the end of a scan. Suggestions in orange, to check. */
async function carteDepuisPhoto(blob) {
  const bmp = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
  const M = window.Assemblage ? Assemblage.MARGE : 0.04;
  try { const det = Etat.detecter(c, { ratio: 0.714, tolerance: 0.035 }); if (det && det.ok && det.quad) return Etat.redresser(c, det.quad, det.paysage, { marge: M, source: c }); } catch (e) { console.error(e); }
  // card not found (photo already cropped, busy background): the whole photo is used as the card
  const W = 750, H = 1050, mx = Math.round(W * M), my = Math.round(H * M), o = document.createElement('canvas'); o.width = W + 2 * mx; o.height = H + 2 * my;
  const x = o.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, mx, my, W, H); return o;
}
async function identifierAjout() {
  if (!photosAjout[0] || !window.Lecture) return;
  const j = ++jetonAjout, info = $('#aInfo'), zone = $('#aLecture');
  info.textContent = 'Reading the card… (name, number, year, set)'; zone.innerHTML = '';
  let faces, r;
  try {
    faces = []; for (const b of photosAjout) faces.push(b ? await carteDepuisPhoto(b) : null);
    const cat = $('#aCat').value || null;
    r = await Lecture.lire(faces, Assemblage.MARGE, Capture.cat(), { categorie: cat, joueurs: nomsJoueurs() });
  } catch (e) { console.error(e); if (j === jetonAjout) info.textContent = 'Could not read the card automatically: please fill in.'; return; }
  if (j !== jetonAjout) return; // another photo was chosen meanwhile
  let vis = [];
  try { if (window.Vision && Object.keys(Vision.charges()).length) vis = Vision.chercher(faces[0], Assemblage.MARGE, $('#aCat').value || r.categorie, 5); } catch (e) { console.error(e); }
  if (vis.length) {
    const v = vis[0], sur = v.distance < 0.72 && (v.ecart || 0) >= 0.12, nn = x => String(x || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
    if (sur) {
      if (!$('#aCat').value) r.categorie = { pokemon: 'Pokémon', magic: 'Magic: The Gathering', yugioh: 'Yu-Gi-Oh!' }[v.source] || r.categorie;
      if (!(r.nom && (nn(r.nom) === nn(v.nom) || nn(v.nom).startsWith(nn(r.nom))))) { r.nom = v.nom; r.numero = null; r.total = null; r.serie = null; r.annee = null; }
      if (!r.numero && v.numero) { r.numero = String(v.numero).replace(/^0+(?=\d)/, ''); r.total = v.total || null; }
      if (!r.serie && v.serie) r.serie = v.serie;
      if (!r.annee && v.annee) r.annee = v.annee;
    }
  }
  // earlier suggestions that were not touched make way for the new reading
  document.querySelectorAll('#ajout .suggere').forEach(e => { if (e.tagName !== 'SELECT') e.value = ''; e.classList.remove('suggere'); });
  const mettre = (id, v) => { const el = $(id); if (v == null || v === '' || el.value.trim()) return false; if (el.tagName === 'SELECT') { const o = [...el.options].find(o => o.value === v || o.text === v); if (!o) return false; el.value = o.value; } else el.value = v; el.classList.add('suggere'); el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => el.classList.remove('suggere'), { once: true }); return true; };
  let n = 0;
  n += mettre('#aCat', r.categorie) ? 1 : 0;
  n += mettre('#aNom', r.nom) ? 1 : 0;
  n += mettre('#aNum', r.numero && r.total ? `${r.numero}/${r.total}` : r.numero) ? 1 : 0;
  n += mettre('#aAn', r.saison || (r.annee ? String(r.annee) : null)) ? 1 : 0;
  n += mettre('#aSerie', r.serie || r.marque) ? 1 : 0;
  n += suggererLigue('#aCat', '#aLigue', '#aLigueBloc', $('#aSerie').value, r.texte) ? 1 : 0;
  info.textContent = n ? 'Suggested from the card (orange): please check before adding.' : 'Nothing could be read with confidence: please fill in.';
  const desc = v => `${esc(v.nom)}${v.serie ? ' · ' + esc(v.serie) : ''}${v.numero ? ' ' + esc(v.numero) + (v.total ? '/' + esc(v.total) : '') : ''}${v.annee ? ' (' + v.annee + ')' : ''}`;
  let h = '';
  if (vis.length) h += '<span class="small">Closest pictures among the reference cards:</span><br>' + vis.slice(0, 4).map((v, i) => `<button type="button" data-v="${i}">${desc(v)}</button>`).join('') + '<br>';
  if (r.candidats && r.candidats.length > 1) h += '<span class="small">Other possible matches:</span><br>' + r.candidats.slice(1, 7).map((c, i) => `<button type="button" data-c="${i + 1}">${esc(c.affichage)} · ${esc(c.set)} ${esc(c.numero)}/${esc(c.total)} (${c.annee})</button>`).join('');
  zone.innerHTML = h ? (n ? `<details><summary>Not the right card? Other matches</summary>${h}</details>` : h) : '';
  zone.onclick = e => {
    const fill = (nom, serie, num, an) => { $('#aNom').value = nom || ''; $('#aSerie').value = serie || ''; $('#aNum').value = num || ''; $('#aAn').value = an || ''; ['#aNom', '#aSerie', '#aNum', '#aAn'].forEach(s => $(s).classList.add('suggere')); candsAjout(); };
    const bv = e.target.closest('[data-v]'); if (bv) { const v = vis[+bv.dataset.v]; return fill(v.nom, v.serie, v.numero ? (v.total ? `${String(v.numero).replace(/^0+(?=\d)/, '')}/${v.total}` : v.numero) : '', v.annee ? String(v.annee) : ''); }
    const b = e.target.closest('[data-c]'); if (b) { const c = r.candidats[+b.dataset.c]; fill(c.affichage, c.set, `${c.numero}/${c.total}`, String(c.annee)); }
  };
  candsAjout();
}
const candsAjout = () => {
  if (!indexer()) return;
  const q = [$('#aNom').value, $('#aAn').value, $('#aSerie').value, $('#aNum').value].join(' ');
  const L = norm($('#aNom').value).length >= 3 ? chercherCatalogue(q, 6) : [];
  $('#aCands').innerHTML = L.length ? `<p class="small">Is it one of these?</p>${L.map(o => `<button type="button" class="carte" data-pick="${esc(o.c.id)}" aria-pressed="${ajoutRef === o.c.id}"><span class="vign">catalogue</span><span><b>${esc((o.c.joueurs || []).join(', '))}</b><span class="sous">${esc(libelleRef(o.c))}</span></span><span>${ajoutRef === o.c.id ? '✓' : ''}</span></button>`).join('')}` : '';
};
['#aNom', '#aAn', '#aSerie', '#aNum'].forEach(s => $(s).addEventListener('input', candsAjout));
$('#aCands').addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (!b) return; ajoutRef = ajoutRef === b.dataset.pick ? null : b.dataset.pick; candsAjout(); });
$('#aOk').onclick = async () => {
  if (!photosAjout[0]) { $('#aErr').textContent = 'Add at least the front photo.'; return; }
  const g = s => $(s).value.trim(), r = ajoutRef && getRef(ajoutRef), s = r ? serieParId[r.serie_id] || {} : {};
  const champs = { ligue: $('#aLigueBloc').hidden ? '' : g('#aLigue'), categorie: g('#aCat') || (r ? s.categorie || 'Basketball' : ''), joueur: g('#aNom') || (r ? (r.joueurs || [])[0] : ''), saison: g('#aAn') || s.saison || '', serie: g('#aSerie') || s.nom || '', numero: g('#aNum') || (r ? r.numero : ''), variante: g('#aVar'), tirage: '', notes: '' };
  const ref = ajoutRef || await trouverRefAuto(champs);
  const minis = []; for (const b of photosAjout) minis.push(b ? await reduire(b, 300) : null);
  const x = { id: uid('x'), cree: new Date().toISOString(), modifie: new Date().toISOString(), origine: 'rapide', possede: $('#aPoss').value === '1', carte_ref: ref, ident: ref ? 'identified' : 'to_identify',
    champs, scans: [], photos: photosAjout.filter(Boolean), mini: minis.filter(Boolean), officiel: null, prix_paye: '', lieu: '', valeur: null };
  try { await DB.put(x, 'exemplaires'); } catch (e) { $('#aErr').textContent = 'Could not save on the phone: ' + (e.message || e); return; }
  if (!x.possede) await suivre('exemplaire', x.id, true);
  onglet('library');
};

/* ---------- Certificate of condition: a light sheet inside the dark app; "Save as PDF" prints only the sheet ---------- */
const LOGO_CLAIR = '<svg viewBox="0 0 120 120" width="30" height="30" aria-hidden="true"><circle cx="60" cy="60" r="46" fill="none" stroke="#C9CED8" stroke-width="9" pathLength="12" stroke-dasharray="0.7 0.3" transform="rotate(-90 60 60)"/><circle cx="60" cy="60" r="46" fill="none" stroke="#FFB224" stroke-width="9" pathLength="12" stroke-dasharray="0.7 0.3 0.7 0.3 0.7 0.3 0.7 0.3 0.7 0.3 0.7 0.3 0.7 0.3 0.7 4.3" transform="rotate(-90 60 60)"/><circle cx="24.2" cy="89" r="7.5" fill="#FFB224"/><rect x="46" y="40" width="28" height="40" rx="3.5" fill="#0B1020"/><path d="M40 43V34H49M71 34H80V43M80 77V86H71M49 86H40V77" fill="none" stroke="#2B50E8" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const libNote = n => { const L = window.LIBS_NOTE || []; const e = L.find(([v]) => n >= v); return e ? e[1] : ''; };
const numCert = s => 'SG-' + String(s.id).replace(/[^a-z0-9]/gi, '').slice(-8).toUpperCase();
const lienVerif = num => location.origin + location.pathname + '?verif=' + encodeURIComponent(num);
function qrSvg(texte) { try { const q = qrcode(0, 'M'); q.addData(texte); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch (e) { return ''; } }
async function pdf(quoi, bouton, s, x) {
  const t = bouton.textContent; bouton.disabled = true; bouton.textContent = 'Making the PDF…'; const w = Rapport.fenetre();
  try { const b = await Rapport[quoi](s, x); await Rapport.montrer(b, Rapport.nomFichier(s, x, quoi === 'rapport' ? 'report' : 'certificate'), w); bouton.textContent = t; }
  catch (e) { console.error(e); if (w) try { w.close(); } catch (e2) {} bouton.textContent = 'Could not make the PDF'; setTimeout(() => { bouton.textContent = t; }, 3000); }
  bouton.disabled = false;
}
function ouvrirCertificat(x, s, r) {
  const N = (s && s.notes) || {}, g = noteScan(s), num = numCert(s);
  const date = new Date(s.cree).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const sous = [x.champs.saison, setEx(x.champs), x.champs.numero && '#' + x.champs.numero, x.champs.variante].filter(Boolean).join(' · ') || (r ? libelleRef(r) : '');
  const imgs = s.images ? s.images.slice(0, 2).map((b, i) => `<img alt="${i ? 'Back' : 'Front'}" src="${url(b)}">`).join('') : '';
  const sn = [['Centering', N.centrage], ['Corners', N.coins], ['Edges', N.bords], ['Surface', N.surface]];
  $('#certificat').innerHTML = `<div class="tete"><button type="button" class="retour rond" data-retour aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button><h1 style="text-align:center">Certificate</h1><span style="width:44px"></span></div>
   <article class="feuilleCert" id="feuilleCert">
    <div class="fcTete">${LOGO_CLAIR}<span><b>Spiral</b>Grade</span></div>
    <h2>Certificate of condition</h2><p class="fcNum">No. ${esc(num)} · ${esc(date)}</p>
    <div class="fcHaut"><div class="fcImgs">${imgs}</div><div class="fcNom"><b>${esc(nomEx(x) || 'Card')}</b><span>${esc(sous)}</span></div>
     <div class="globale fcAnneau" style="--p:${g != null ? Math.min(1, g / 10) : 0}"><b>${esc(g ?? '—')}</b></div></div>
    <div class="fcNotes">${sn.map(([l, v]) => `<div><b>${v == null ? '—' : esc(v)}</b><span>${l}</span></div>`).join('')}</div>
    <dl class="fcFaits"><dt>Grade</dt><dd>${esc(g ?? '—')}${g != null ? ' · ' + esc(libNote(g)) : ''}</dd>
     ${N.psa ? `<dt>PSA style</dt><dd>≈ ${esc(N.psa.note)}</dd>` : ''}${N.bgs != null ? `<dt>BGS style</dt><dd>≈ ${esc(N.bgs)}</dd>` : ''}
     <dt>Scan</dt><dd>360 Scan, ${s.images && s.images.length > 1 ? 'front and back' : 'front'}</dd>
     <dt>Card fingerprint</dt><dd>${s.empreinte ? 'Recorded' : 'Not recorded'}</dd></dl>
    <div class="fcQr">${qrSvg(lienVerif(num))}<p class="fcVerif">Scan to verify, or enter No. <span style="white-space:nowrap">${esc(num)}</span> in SpiralGrade → Verify a certificate. Estimate made from photos on our own scale, aligned with PSA and BGS. Not an official grade.</p></div>
   </article>
   <div class="barre" style="display:grid"><button type="button" class="prim" id="certPartager">Share the certificate</button><button type="button" id="certPdf">Save as PDF</button></div>`;
  $('#certPdf').onclick = () => pdf('certificat', $('#certPdf'), s, x);
  $('#certPartager').onclick = async () => {
    const t = `SpiralGrade certificate ${num} (verify: ${lienVerif(num)}): ${nomEx(x) || 'card'}${sous ? ' (' + sous + ')' : ''}, grade ${g ?? '—'} ${g != null ? libNote(g) : ''} · ${sn.map(([l, v]) => `${l} ${v ?? '—'}`).join(', ')}.`;
    try { if (navigator.share) await navigator.share({ title: 'SpiralGrade certificate', text: t }); else { await navigator.clipboard.writeText(t); $('#certPartager').textContent = 'Copied'; } } catch (e) {}
  };
  onglet('certif', true);
}

/* ---------- 3D view of a card: front and back on a turning card (drag to turn, pinch or wheel to zoom, double tap to reset) ---------- */
function vue3d(s, x) {
  const scan = s && s.images && s.images.length, imgs = scan ? s.images.slice(0, 2) : (x.photos || []).slice(0, 2);
  if (!imgs.length) return '';
  const ratio = s && s.type === 'boitier' ? 0.617 : 0.714, m = scan && window.Assemblage ? Assemblage.MARGE : 0;
  const face = (b, cls, lib) => b ? `<div class="f ${cls}"><img alt="${lib}" src="${url(b)}" style="width:${(1 + 2 * m) * 100}%;height:${(1 + 2 * m) * 100}%;left:${-m * 100}%;top:${-m * 100}%"></div>`
    : `<div class="f ${cls} sans"><span>No ${lib.toLowerCase()} photo</span></div>`;
  return `<div class="v3d" id="v3d"><div class="v3dScene" id="v3dScene"><div class="v3dCarte" id="v3dCarte" style="aspect-ratio:${ratio}">${face(imgs[0], 'av', 'Front')}${face(imgs[1], 'ar', 'Back')}${[-3, -2, -1, 0, 1, 2, 3].map(k => `<i class="couche" style="transform:translateZ(calc(var(--ep) * ${k / 6.4}))"></i>`).join('')}<i class="reflet"></i></div></div>
   <div class="v3dBarre"><button type="button" data-v3d="flip">Flip</button><button type="button" data-v3d="reset">Reset</button><span class="small">Drag to turn · pinch to zoom</span></div></div>`;
}
function initVue3d() {
  const sc = document.getElementById('v3dScene'), C = document.getElementById('v3dCarte'); if (!sc || !C) return;
  const R = C.querySelector('.reflet');
  let rx = -6, ry = 14, z = 1, px = 0, py = 0; const P = new Map(); let pinch = null, dernierTap = 0;
  const maj = () => { C.style.transform = `translate(${px}px,${py}px) scale(${z}) rotateX(${rx}deg) rotateY(${ry}deg)`; const a = ((ry % 360) + 360) % 360; C.classList.toggle('dos', Math.cos(ry * Math.PI / 180) * Math.cos(rx * Math.PI / 180) < 0); R.style.backgroundPosition = `${50 + (a > 180 ? a - 360 : a) * 1.2}% 0`; R.style.opacity = Math.cos(a * Math.PI / 180) > 0 ? 1 : 0; };
  const borne = (v, a, b) => Math.max(a, Math.min(b, v));
  const reset = () => { rx = -6; ry = 14; z = 1; px = py = 0; C.classList.remove('glisse'); maj(); };
  sc.onpointerdown = e => { sc.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); C.classList.add('glisse');
    if (P.size === 2) { const [a, b] = [...P.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, px, py }; }
    const t = Date.now(); if (P.size === 1 && t - dernierTap < 300) reset(); dernierTap = t; };
  sc.onpointermove = e => { const o = P.get(e.pointerId); if (!o) return; const dx = e.clientX - o.x, dy = e.clientY - o.y; P.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (P.size === 1 && !pinch) { ry += dx * 0.5; rx = borne(rx - dy * 0.4, -70, 70); }
    else if (P.size === 2 && pinch) { const [a, b] = [...P.values()]; z = borne(pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, 1, 5); px = pinch.px + (a.x + b.x) / 2 - pinch.mx; py = pinch.py + (a.y + b.y) / 2 - pinch.my; if (z === 1) { px = py = 0; } }
    maj(); };
  const fin = e => { P.delete(e.pointerId); if (P.size < 2) pinch = null; if (!P.size) C.classList.remove('glisse'); };
  sc.onpointerup = fin; sc.onpointercancel = fin;
  sc.onwheel = e => { e.preventDefault(); z = borne(z * Math.exp(-e.deltaY * 0.002), 1, 5); if (z === 1) px = py = 0; maj(); };
  document.getElementById('v3d').querySelector('.v3dBarre').onclick = e => { const b = e.target.closest('[data-v3d]'); if (!b) return; C.classList.remove('glisse'); if (b.dataset.v3d === 'flip') ry += 180; else reset(); maj(); };
  maj();
}

/* ---------- Sell a card: a listing draft made from the scan (title, description, item specifics, photos, report image).
   The user publishes it on his own eBay account; SpiralGrade never sells. "SPG" = SpiralGrade in titles. ---------- */
const numCertif = s => 'SG-' + String(s.id).replace(/[^a-z0-9]/gi, '').slice(-8).toUpperCase();
const SPORT_EBAY = { 'American football': 'Football', 'Ice hockey': 'Hockey', 'Soccer': 'Soccer', 'Basketball': 'Basketball', 'Baseball': 'Baseball', 'Tennis': 'Tennis', 'Golf': 'Golf', 'Racing': 'Racing', 'Combat sports': 'MMA / Boxing / Wrestling' };
const etatEbay = g => g == null ? '' : g >= 8 ? 'Near Mint or Better' : g >= 6 ? 'Excellent' : g >= 4 ? 'Very Good' : 'Poor';
function annonceVente(x, s, r, cert) {
  const C = x.champs || {}, N = (s && s.notes) || {}, g = cert ? noteScan(s) : null;
  const auto = /auto/i.test([C.variante, C.notes].join(' ')) || !!(s && s.signature);
  const rc = r && r.rc;
  const tirage = C.tirage && !/^\/?\s*$/.test(C.tirage) ? (String(C.tirage).startsWith('/') ? C.tirage : '/' + C.tirage) : '';
  const morceaux = [C.saison, C.serie && !String(C.serie).startsWith(C.saison || '\u0000') ? C.serie : C.serie, nomEx(x), C.numero && '#' + C.numero, C.variante, tirage, rc && 'RC', auto && !/auto/i.test(C.variante || '') && 'Auto', g != null && 'SPG ' + g];
  let titre = morceaux.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  if (titre.length > 80) titre = titre.slice(0, 80).replace(/\s+\S*$/, '');
  const defs = (N.defauts || []).slice(0, 6).map(d => '- ' + (d.face === 'recto' ? 'Front' : 'Back') + ': ' + String(d.texte).replace(/^(front|back):\s*/i, ''));
  const desc = [
    `${nomEx(x) || 'Card'}${[C.saison, C.serie].filter(Boolean).length ? ' – ' + [C.saison, C.serie].filter(Boolean).join(' ') : ''}${C.numero ? ' #' + C.numero : ''}${C.variante ? ' (' + C.variante + ')' : ''}.`,
    '',
    g != null ? [
      `Condition: SpiralGrade condition scan (SPG) ${g}${libNote(g) ? ' – ' + libNote(g) : ''}. This is an estimate made from a 360° phone scan, not an official grade from a grading company.`,
      `Centering ${N.centrage ?? '—'} · Corners ${N.coins ?? '—'} · Edges ${N.bords ?? '—'} · Surface ${N.surface ?? '—'}${s.centrage && s.centrage.recto && !s.centrage.recto.incomplet ? ' (front centering ' + (s.centrage.recto.gd != null ? s.centrage.recto.gd + '/' + (100 - s.centrage.recto.gd) : '—') + ' left/right, ' + (s.centrage.recto.hb != null ? s.centrage.recto.hb + '/' + (100 - s.centrage.recto.hb) : '—') + ' top/bottom)' : ''}.`,
      ...(defs.length ? ['What the scan noticed:', ...defs] : ['The scan noticed no notable defect.']),
      `SpiralGrade report no. ${numCertif(s)}, ${String(s.cree).slice(0, 10)}. The report is shown in the photos.`
    ].join('\n') : 'Raw card, not graded. Please look at the photos for the condition.',
    auto ? 'Autograph: ' + (s && s.signature ? 'photographed in detail in the scan; autograph grade not given yet.' : 'see photos.') : null,
    auto ? '' : null,
    '',
    'The photos show the card you will receive.'
  ].filter(v => v != null).join('\n');
  const specs = [['Sport', SPORT_EBAY[C.categorie] || ''], ['Game', SPORT_EBAY[C.categorie] ? '' : C.categorie], [SPORT_EBAY[C.categorie] ? 'Player/Athlete' : 'Character', nomEx(x)], ['League', C.ligue],
    ['Season', C.saison], ['Manufacturer', C.fabricant || (r && (serieParId[r.serie_id] || {}).fabricant) || ''], ['Set', C.serie], ['Card Number', C.numero], ['Parallel/Variety', C.variante], ['Print Run', tirage],
    ['Features', [rc && 'Rookie', auto && 'Autograph'].filter(Boolean).join(', ')], ['Autographed', auto ? 'Yes' : 'No'], ['Graded', 'No'], ['Card Condition', etatEbay(g)]].filter(([, v]) => v);
  return { titre, desc, specs, g };
}
/* Scan images keep a 4% margin around the card (needed to measure the edges): cut it before any use outside the library. */
async function recadrer(blob) {
  const m = window.Assemblage ? Assemblage.MARGE : 0.04;
  try { const b = await createImageBitmap(blob), W = b.width, H = b.height, mx = Math.round(W * m / (1 + 2 * m)), my = Math.round(H * m / (1 + 2 * m)), c = document.createElement('canvas');
    c.width = W - 2 * mx; c.height = H - 2 * my; c.getContext('2d').drawImage(b, mx, my, c.width, c.height, 0, 0, c.width, c.height);
    return await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.92)); } catch (e) { return blob; }
}
/* Report image for the listing: a light sheet, like the certificate. */
async function imageRapport(x, s) {
  const N = (s && s.notes) || {}, g = noteScan(s), W = 1200, H = 1500, c = document.createElement('canvas'); c.width = W; c.height = H;
  const k = c.getContext('2d'), F = (w, z) => `${w} ${z}px "Space Grotesk", Inter, system-ui, sans-serif`;
  k.fillStyle = '#FFFFFF'; k.fillRect(0, 0, W, H); k.fillStyle = '#FF8A1F'; k.fillRect(0, 0, W, 14);
  k.fillStyle = '#0B1020'; k.font = F(700, 54); k.fillText('Spiral', 70, 110); const ws = k.measureText('Spiral').width; k.font = F(400, 54); k.fillText('Grade', 70 + ws, 110);
  k.font = F(700, 40); k.fillText('Condition report', 70, 190); k.fillStyle = '#4A5367'; k.font = F(400, 28);
  k.fillText(`No. ${numCertif(s)} · ${new Date(s.cree).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`, 70, 236);
  const img = s.images && s.images[0] && await recadrer(s.images[0]);
  if (img) { try { const b = await createImageBitmap(img), h = 520, w = Math.round(h * b.width / b.height); k.drawImage(b, 70, 290, w, h); k.strokeStyle = '#E2E5EB'; k.lineWidth = 2; k.strokeRect(70, 290, w, h); } catch (e) {} }
  const cx = 860, cy = 470, R = 150; k.lineWidth = 26; k.strokeStyle = '#E8EAF0'; k.beginPath(); k.arc(cx, cy, R, 0, Math.PI * 2); k.stroke();
  if (g != null) { const gr = k.createLinearGradient(cx - R, cy - R, cx + R, cy + R); gr.addColorStop(0, '#FFB224'); gr.addColorStop(1, '#FF7A1A'); k.strokeStyle = gr; k.lineCap = 'round'; k.beginPath(); k.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, g / 10)); k.stroke(); }
  k.fillStyle = '#0B1020'; k.textAlign = 'center'; k.font = F(700, 110); k.fillText(String(g ?? '—'), cx, cy + 38); k.font = F(500, 30); k.fillStyle = '#4A5367'; k.fillText(libNote(g) || '', cx, cy + R + 70);
  const sn = [['Centering', N.centrage], ['Corners', N.coins], ['Edges', N.bords], ['Surface', N.surface]];
  sn.forEach(([l, v], i) => { const x0 = 70 + i * 270; k.fillStyle = '#F4F5F8'; k.fillRect(x0, 880, 250, 150); k.fillStyle = '#0B1020'; k.font = F(700, 62); k.fillText(String(v ?? '—'), x0 + 125, 960); k.font = F(500, 28); k.fillStyle = '#4A5367'; k.fillText(l, x0 + 125, 1008); });
  k.textAlign = 'left'; k.fillStyle = '#0B1020'; k.font = F(700, 32); k.fillText(nomEx(x) || 'Card', 70, 1100);
  k.fillStyle = '#4A5367'; k.font = F(400, 26); k.fillText([x.champs.saison, x.champs.serie, x.champs.numero && '#' + x.champs.numero, x.champs.variante].filter(Boolean).join(' · ').slice(0, 70), 70, 1142);
  const defs = (N.defauts || []).slice(0, 5); k.font = F(400, 24);
  defs.forEach((d, i) => k.fillText('• ' + String(d.texte).slice(0, 80), 70, 1200 + i * 36));
  k.fillStyle = '#4A5367'; k.font = F(400, 22);
  k.fillText('Estimate made from a 360° phone scan on the SpiralGrade scale. Not an official grade.', 70, H - 60);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.9));
}
async function ouvrirVente(x, s, r, cert) {
  const A = annonceVente(x, s, r, cert);
  libererUrls();
  const photos = [];
  if (s && s.images) for (const [i, b] of s.images.slice(0, 2).entries()) photos.push({ nom: (i ? 'back' : 'front') + '.jpg', blob: await recadrer(b), lib: i ? 'Back' : 'Front' });
  else (x.photos || []).slice(0, 2).forEach((b, i) => photos.push({ nom: (i ? 'back' : 'front') + '.jpg', blob: b, lib: i ? 'Back' : 'Front' }));
  if (cert) { const rap = await imageRapport(x, s); if (rap) photos.push({ nom: 'spiralgrade-report.jpg', blob: rap, lib: 'Report' }); }
  const base = (nomEx(x) || 'card').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  $('#vente').innerHTML = `<div class="tete"><button type="button" class="retour rond" data-retour aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button><h1>Sell this card</h1></div>
   <p class="small">A listing draft made from your scan. Check it, set your price, then copy it into your own eBay listing. You sell and ship the card yourself.</p>
   ${cert ? '' : '<p class="alerte">This card is not certified: the draft has no SpiralGrade grade. Certify it with a 360 Scan to add the grade and the report photo.</p>'}
   <label for="vTitre">Title <span class="small" id="vNb"></span></label><input id="vTitre" maxlength="80" value="${esc(A.titre)}">
   <button type="button" class="copier" data-copie="vTitre">Copy the title</button>
   <label for="vPrix">Your price</label><input id="vPrix" inputmode="decimal" placeholder="e.g. 25" value="${esc(x.prix_vente || '')}">
   <label for="vDesc">Description</label><textarea id="vDesc" rows="12">${esc(A.desc)}</textarea>
   <button type="button" class="copier" data-copie="vDesc">Copy the description</button>
   <h2>Item specifics</h2><dl class="faits">${A.specs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
   <button type="button" class="copier" data-copie="specs">Copy the item specifics</button>
   <h2>Photos</h2><div class="faces vPhotos">${photos.map((p, i) => `<figure><img alt="${esc(p.lib)}" src="${url(p.blob)}"><figcaption><a href="${url(p.blob)}" download="${esc(base + '-' + p.nom)}">Download ${esc(p.lib.toLowerCase())}</a></figcaption></figure>`).join('')}</div>
   ${navigator.canShare ? '<button type="button" id="vPartager" style="width:100%">Share the photos</button>' : ''}
   <p class="small">Coming later: publish directly on your eBay account from the app.</p>`;
  const nb = () => { $('#vNb').textContent = `${$('#vTitre').value.length}/80`; }; nb(); $('#vTitre').oninput = nb;
  $('#vPrix').onchange = async () => { x.prix_vente = $('#vPrix').value.trim(); await DB.put(x, 'exemplaires'); };
  $('#vente').onclick = async e => {
    const b = e.target.closest('[data-copie]'); if (!b) return;
    const t = b.dataset.copie === 'specs' ? A.specs.map(([k, v]) => `${k}: ${v}`).join('\n') : $('#' + b.dataset.copie).value;
    try { await navigator.clipboard.writeText(t); const o = b.textContent; b.textContent = 'Copied'; setTimeout(() => b.textContent = o, 1500); } catch (er) { b.textContent = 'Select the text and copy it'; }
  };
  if ($('#vPartager')) $('#vPartager').onclick = async () => {
    const files = photos.map(p => new File([p.blob], base + '-' + p.nom, { type: 'image/jpeg' }));
    try { if (navigator.canShare({ files })) await navigator.share({ files, title: A.titre }); } catch (er) {}
  };
  onglet('vente', true);
}

/* ---------- Scan tab: certificate check, certifying an existing card ---------- */
async function bandeauCertif() {
  const b = $('#bandeauCertif'); if (!App.aCertifier) { b.hidden = true; return; }
  const x = await DB.get(App.aCertifier, 'exemplaires'); if (!x) { App.aCertifier = null; b.hidden = true; return; }
  b.hidden = false; b.innerHTML = `Certifying <b>${esc(nomEx(x) || 'your card')}</b>: the new scan will be attached to it. <button type="button" id="annulCertif" style="min-height:34px;padding:2px 10px;margin-left:6px">Cancel</button>`;
  $('#annulCertif').onclick = () => { App.aCertifier = null; bandeauCertif(); };
}
/* Scan home: results waiting for payment (billing preview). */
async function bandeauPaiement() {
  const b = $('#bandeauPaiement'); if (!b) return;
  let n = 0; try { n = (await DB.tout('cartes')).filter(enAttente).length; } catch (e) {}
  b.hidden = !n; if (n) b.innerHTML = `<div><b>${n} result${n > 1 ? 's' : ''} waiting for payment</b><span>Overall grade shown; the detailed reports unlock with one payment.</span></div><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>`;
}
document.addEventListener('change', e => {
  if (e.target.id !== 'billingPreview') return;
  try { localStorage.setItem('billingPreview', e.target.checked ? '1' : '0'); if (!e.target.checked) localStorage.setItem('plan', 'free'); } catch (e2) {}
  if (window.UI && UI.majProfondeur) UI.majProfondeur(); renderCompte();
});
/* My data: the collection as a spreadsheet (portability). */
$('#btnCsv').onclick = async () => {
  const [ex, sc] = await Promise.all([tous('exemplaires'), tous('cartes')]), parId = Object.fromEntries(sc.map(x => [x.id, x]));
  const cols = ['Player or character', 'Category', 'Season', 'Maker', 'Set', 'Insert or rarity', 'Team', 'Language', 'Number', 'Parallel / finish', 'Mine', 'SpiralGrade grade', 'Scan level', 'Official grade', 'Binders', 'Price', 'Place', 'Notes', 'Added'];
  const q = v => { const t = String(v ?? ''); return /[",\n;]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const L = ex.map(x => { const s = parId[x.dernier_scan], c = x.champs || {}; return [c.joueur, c.categorie, c.saison, c.marque, c.serie, c.insert, c.equipe, c.langue, c.numero, c.variante, x.possede ? 'yes' : 'no', s ? noteScan(s) : '', s ? s.niveau_scan || '' : '', x.officiel ? x.officiel.organisme + ' ' + x.officiel.note : '', (x.classeurs || []).join(' / '), c.prix, c.lieu, c.notes, String(x.cree || '').slice(0, 10)].map(q).join(','); });
  const blob = new Blob(['\ufeff' + [cols.join(','), ...L].join('\r\n')], { type: 'text/csv' }), nom = `spiralgrade-collection-${new Date().toISOString().slice(0, 10)}.csv`;
  try { const f = new File([blob], nom, { type: 'text/csv' }); if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};
/* My data: erase everything on this phone (two taps). */
/* AI surface check (test phase): a file with the result for one or more scans, keyed by scan id */
$('#btnIA').onclick = () => $('#fIA').click();
$('#fIA').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; let J;
  try { J = JSON.parse(await f.text()); } catch (er) { alert('This is not a valid AI check file.'); return; }
  const L = Array.isArray(J) ? J : J.scans ? Object.entries(J.scans).map(([id, v]) => ({ id, ...v })) : [J];
  let n = 0;
  for (const x of L) {
    const s = x && x.id && await DB.get(x.id); if (!s || !s.notes) continue;
    s.ia = x; s.notes = Noter.appliquerIA(s.notes, x, s.centrage, s.capture);
    for (const [i, nom] of (s.faces || []).entries()) { const b = s.images && s.images[i]; if (!b) continue;
      try { const bmp = await createImageBitmap(b), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
        const d = s.notes.defauts.filter(z => z.face === nom).map(z => ({ ...z, face: i }));
        s.annotes = s.annotes || {}; s.annotes[nom] = await new Promise(ok => Mesure.annoter(c, d).toBlob(ok, 'image/jpeg', 0.88)); } catch (er) { console.error(er); } }
    await DB.put(s); n++;
  }
  e.target.value = '';
  alert(n ? `${n} scan${n > 1 ? 's' : ''} updated with the AI check.` : 'No matching scan on this phone.');
};
$('#btnEffacer').onclick = async () => {
  const b = $('#btnEffacer'); if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Tap again: delete everything, for good'; setTimeout(() => { b.dataset.ok = ''; b.textContent = 'Delete all my data'; }, 6000); return; }
  b.disabled = true; b.textContent = 'Deleting…';
  try { if (DB.db) DB.db.close(); } catch (e) {}
  await new Promise(ok => { const r = indexedDB.deleteDatabase('capture-cartes'); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
  try { localStorage.clear(); } catch (e) {}
  try { for (const k of await caches.keys()) if (!/^capture-v/.test(k)) await caches.delete(k); } catch (e) {}
  location.reload();
};
$('#btnVerif').onclick = async () => {
  const org = $('#cOrg').value, n = $('#cNum').value.trim(), out = $('#verifRes');
  if (!n) { out.textContent = 'Enter the certificate number.'; return; }
  if (org === 'app') {
    const N = n.toUpperCase(), s = (await DB.get(n)) || (await tous('cartes')).find(c => numCert(c) === N); const x = s && (await tous('exemplaires')).find(e => (e.scans || []).includes(s.id));
    out.innerHTML = s && noteScan(s) != null ? `Certificate found on this phone: ${esc(x ? nomEx(x) : 'card')}, grade ${esc(noteScan(s))}, scanned ${esc(String(s.cree).slice(0, 10))}.` : 'Not found on this phone. Checking certificates made on other phones comes with the online library.';
    return;
  }
  if (org === 'PSA') { out.innerHTML = `Opening the PSA certificate page in your browser.`; window.open('https://www.psacard.com/cert/' + encodeURIComponent(n), '_blank', 'noopener'); return; }
  out.textContent = `For ${org}, check the number on the company's website. Fake-slab checks come with the graded-card scan.`;
};

/* ---------- Verify: scan a QR code (our certificate, or the label of a PSA, BGS, SGC or CGC slab) ---------- */
var qrFlux = null, qrBoucle = null;
function lireQr(t) {
  t = String(t || '').trim(); let m;
  if ((m = /[?&]verif=([^&#]+)/.exec(t))) return { org: 'app', num: decodeURIComponent(m[1]) };
  if ((m = /psacard\.com\/cert\/(\d+)/i.exec(t))) return { org: 'PSA', num: m[1] };
  if ((m = /beckett\.com.*?(\d{6,})/i.exec(t))) return { org: 'BGS', num: m[1] };
  if ((m = /gosgc\.com.*?(\d{6,})/i.exec(t))) return { org: 'SGC', num: m[1] };
  if ((m = /cgccards\.com.*?(\d{6,})/i.exec(t))) return { org: 'CGC', num: m[1] };
  if ((m = /^SG-[A-Z0-9]+$/i.exec(t))) return { org: 'app', num: t };
  if ((m = /(\d{6,})/.exec(t))) return { org: null, num: m[1] };
  return null;
}
function qrArret() { clearInterval(qrBoucle); qrBoucle = null; if (qrFlux) qrFlux.getTracks().forEach(t => t.stop()); qrFlux = null; $('#qrZone').hidden = true; $('#btnQr').hidden = false; }
async function qrDecodeur() {
  if ('BarcodeDetector' in window) { try { if ((await BarcodeDetector.getSupportedFormats()).includes('qr_code')) { const d = new BarcodeDetector({ formats: ['qr_code'] }); return async v => { const r = await d.detect(v); return r[0] && r[0].rawValue; }; } } catch (e) {} }
  if (!window.jsQR) await new Promise((ok, ko) => { const sc = document.createElement('script'); sc.src = 'vendor/jsQR.min.js'; sc.onload = ok; sc.onerror = ko; document.head.appendChild(sc); });
  const c = document.createElement('canvas'), cx = c.getContext('2d', { willReadFrequently: true });
  return async v => { const w = Math.min(800, v.videoWidth), h = Math.round(v.videoHeight * w / v.videoWidth); if (!w || !h) return null; c.width = w; c.height = h; cx.drawImage(v, 0, 0, w, h); const r = jsQR(cx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' }); return r && r.data; };
}
$('#btnQr').onclick = async () => {
  $('#verifRes').textContent = '';
  try { qrFlux = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } } }); }
  catch (e) { $('#verifRes').textContent = 'Camera unavailable: type the number instead.'; return; }
  $('#qrZone').hidden = false; $('#btnQr').hidden = true;
  const v = $('#qrVideo'); v.srcObject = qrFlux; await v.play().catch(() => {});
  let lire; try { lire = await qrDecodeur(); } catch (e) { qrArret(); $('#verifRes').textContent = 'QR reading is not available here: type the number instead.'; return; }
  let occupe = false;
  qrBoucle = setInterval(async () => {
    if (occupe || !qrFlux) return; occupe = true;
    try {
      const t = await lire(v); if (!t) return;
      const r = lireQr(t);
      if (!r) { $('#qrInfo').textContent = 'This QR code is not a certificate. Try again or type the number.'; return; }
      qrArret(); if (r.org) $('#cOrg').value = r.org; $('#cNum').value = r.num; $('#btnVerif').click();
    } catch (e) {} finally { occupe = false; }
  }, 250);
};
$('#qrStop').onclick = qrArret;
/* A certificate QR code opens the app with ?verif=SG-…: show the result straight away. */
(() => {
  const m = /[?&]verif=([^&#]+)/.exec(location.search); if (!m) return;
  history.replaceState(null, '', location.pathname);
  setTimeout(() => { onglet('scan'); $('#blocVerif').hidden = false; $('#lienVerif').setAttribute('aria-expanded', 'true'); $('#cOrg').value = 'app'; $('#cNum').value = decodeURIComponent(m[1]); $('#btnVerif').click(); $('#blocVerif').scrollIntoView(); }, 600);
})();

/* ---------- Game catalogues to download (open data, see catalogues/LICENCES.md) ---------- */
let LISTE_CAT = null;
async function listeCatalogues() { if (!LISTE_CAT) { try { LISTE_CAT = (await (await fetch('catalogues/index.json', { cache: 'no-cache' })).json()).catalogues; } catch (e) { LISTE_CAT = []; } } return LISTE_CAT; }
/* Game catalogues are fetched by themselves the first time they are needed (until the server database exists). */
const SOURCE_CAT = { 'Pokémon': 'pokemon', 'Magic: The Gathering': 'magic', 'Yu-Gi-Oh!': 'yugioh', 'Disney Lorcana': 'lorcana', 'Disney': 'lorcana', 'Saint Seiya': 'saintseiya', 'Dragon Ball': 'dragonball' };
const enCoursCat = {};
async function assurerCatalogue(source) {
  if (!source || FICHIERS.some(d => d.source === source)) return false;
  if (libere) { await rechargerSiLibere(); if (FICHIERS.some(d => d.source === source)) return false; }
  if (!enCoursCat[source]) enCoursCat[source] = (async () => {
    const c = (await listeCatalogues()).find(x => x.source === source); if (!c) return false;
    try {
      const t = await (await fetch('catalogues/' + c.fichier, { cache: 'no-cache' })).text(), d = JSON.parse(t);
      if (!d.produits || !d.cartes) return false;
      await DB.put({ id: 'catalogue-' + source, json: t, charge: new Date().toISOString(), nom: c.nom }, 'donnees');
      await chargerTopps(); indexer(); return true;
    } catch (e) { return false; } // offline: tried again next time
    finally { delete enCoursCat[source]; }
  })();
  return enCoursCat[source];
}
const assurerCategorie = cat => assurerCatalogue(SOURCE_CAT[cat]);
async function assurerTous() { let n = false; for (const c of await listeCatalogues()) n = (await assurerCatalogue(c.source)) || n; return n; }
/* Card ids start with the set id: "pokemon-…", "magic-…" → the catalogue a saved card needs. */
const sourceDeRef = id => { const m = /^(pokemon|magic|yugioh|lorcana)-/.exec(String(id || '')); return m ? m[1] : null; };
async function trouverRefAuto(ch) { await assurerCategorie((ch || {}).categorie); return trouverRef(ch); }
async function renderJeux(el) {
  const L = await listeCatalogues(), charges = new Map(FICHIERS.map(d => [d.source, d]));
  if (!L.length) { el.innerHTML = '<p class="small">The game catalogues can be downloaded when the phone is online.</p>'; return; }
  el.innerHTML = '<p class="small">Each game catalogue comes by itself the first time you need it (a scan, a search, a filter), then works offline. Remove the games you do not collect to save memory.</p>' + L.map(c => {
    const d = charges.get(c.source), aJour = d && d.genere >= c.date;
    return `<div class="item jeu"><div><b>${esc(c.nom)}</b><span class="small">${c.cartes.toLocaleString('en')} cards, ${c.series.toLocaleString('en')} sets · ${c.mo} MB · source ${esc(c.origine)}${d ? ` · <span class="ok">on this phone</span>` : ''}</span></div>
      <span>${!d || !aJour ? `<button type="button" data-tele="${esc(c.source)}" style="padding:4px 12px">${d ? 'Update' : 'Download'}</button>` : ''}${d ? ` <button type="button" data-retire="${esc(c.source)}" style="padding:4px 12px">Remove</button>` : ''}</span></div>`;
  }).join('');
  el.querySelectorAll('[data-tele]').forEach(b => b.onclick = async () => {
    const c = L.find(x => x.source === b.dataset.tele); b.disabled = true; b.textContent = 'Downloading…';
    try {
      const t = await (await fetch('catalogues/' + c.fichier, { cache: 'no-cache' })).text(), d = JSON.parse(t);
      if (!d.produits || !d.cartes) throw new Error('not a catalogue file');
      await DB.put({ id: 'catalogue-' + c.source, json: t, charge: new Date().toISOString(), nom: c.nom }, 'donnees');
      await chargerTopps(); indexer(); renderJeux(el); if ($('#catalogue').hidden === false) renderCatalogue();
    } catch (e) { b.textContent = 'Failed: try again online'; b.disabled = false; }
  });
  el.querySelectorAll('[data-retire]').forEach(b => b.onclick = async () => { await DB.suppr('catalogue-' + b.dataset.retire, 'donnees'); await chargerTopps(); indexer(); renderJeux(el); if ($('#catalogue').hidden === false) renderCatalogue(); });
}

/* ---------- Account ---------- */
$('#catFichier').addEventListener('change', async () => {
  const f = $('#catFichier').files[0]; if (!f) return; const out = $('#catDonnees');
  try {
    const t = await f.text(), d = JSON.parse(t);
    if (d.type === 'empreintes' && window.Vision) { // picture fingerprints (recognising a card by its picture)
      await DB.put({ id: 'empreintes-' + d.source, json: t, charge: new Date().toISOString(), nom: f.name }, 'donnees');
      const n = Vision.charger(d); out.textContent = `Picture recognition loaded: ${n.toLocaleString('en')} ${d.source} cards.`; return;
    }
    if (!d.produits || !d.cartes) throw new Error('not a catalogue file');
    const src = String(d.source || 'topps').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await DB.put({ id: 'catalogue-' + src, json: t, charge: new Date().toISOString(), nom: f.name }, 'donnees');
    await chargerTopps(); indexer(); out.textContent = `Loaded: ${d.produits.length} sets, ${d.cartes.length.toLocaleString('en')} cards.`;
  } catch (e) { out.textContent = 'This file could not be loaded: ' + (e.message || e); }
});
async function renderCompte() {
  $('#catDonnees').textContent = FICHIERS.length ? 'Loaded on this phone: ' + FICHIERS.map(d => `${d.nom || (d.source === 'topps' ? 'Topps checklists' : d.source)}: ${d.produits.length} sets, ${d.cartes.length.toLocaleString('en')} cards (${String(d.charge || '').slice(0, 10)})`).join(' · ') + '. Load a newer file of the same kind to replace it.' : 'Extra checklists can be loaded from a file on this phone (kept on the phone only).';
  if (window.Vision) { const v = Vision.charges(), k = Object.keys(v); if (k.length) $('#catDonnees').textContent += ' Picture recognition: ' + k.map(x => `${x} ${v[x].toLocaleString('en')} cards`).join(', ') + '.'; }
  renderJeux($('#jeuxCompte'));
  if (window.Offre) Offre.renderFacturation($('#facturationBloc'));
  try { const c = JSON.parse(localStorage.getItem('camInfo') || 'null'); if (c) $('#camInfo').textContent = [c.modele, c.largeur && `${c.largeur}×${c.hauteur} video` + (c.largeur_max ? ` (up to ${c.largeur_max}×${c.hauteur_max})` : ''), c.focus ? (c.focus.includes('continuous') ? 'autofocus' : 'focus: ' + c.focus.join('/')) : null, c.torche ? 'light' : 'no light control', c.zoom_max > 1 ? `zoom ×${c.zoom_max}` : null].filter(Boolean).join(' · ') + '. Used to check that scans are sharp enough.'; } catch (e) {}
  [['consPhotos', '1'], ['consStats', '0']].forEach(([k, d]) => { const c = $('#' + k); let v = d; try { v = localStorage.getItem(k) ?? d; } catch (e) {} c.checked = v === '1'; c.onchange = () => { try { localStorage.setItem(k, c.checked ? '1' : '0'); } catch (e) {} }; });
  { let v = '0'; try { v = localStorage.getItem('billingPreview') || '0'; } catch (e) {} $('#billingPreview').checked = v === '1'; }
  if (window.Capture) { Capture.renderListe(); $('#versionApp').textContent = 'App version ' + Capture.version; }
  try { const e = await navigator.storage.estimate(); $('#stockage').textContent = `Space used on this phone: ${(e.usage / 1048576).toFixed(0)} MB.`; } catch (e) {}
}

/* ---------- Called by the scan (capture.js) ---------- */
/* ---------- Games: the cards of this library (own photos only) and wrong answers taken from the catalogues ---------- */
async function jeuxDonnees() {
  await rechargerSiLibere(); indexer();
  const { ex, sc } = await charger();
  const cartes = ex.map(x => {
    const s = x.dernier_scan ? sc[x.dernier_scan] : null, r = x.carte_ref && getRef(x.carte_ref), se = r ? serieParId[r.serie_id] || {} : {};
    const imgs = s && s.images && s.images.length ? s.images : x.photos || [];
    const officielle = x.officiel && parseFloat(String(x.officiel.note).replace(',', '.'));
    const note = Number.isFinite(officielle) ? officielle : certifie(x, sc) ? noteScan(s) : null;
    return { id: x.id, imgs: imgs.slice(0, 2), cat: x.champs.categorie || se.categorie || '', nom: x.champs.joueur || (r ? (r.joueurs || [])[0] : '') || '',
      saison: x.champs.saison || se.saison || '', serie: x.champs.serie || se.nom || '', numero: x.champs.numero || (r ? r.numero : '') || '', variante: x.champs.variante || (r ? r.section : '') || '',
      note, noteSrc: Number.isFinite(officielle) ? `${x.officiel.organisme} ${x.officiel.note}` : note != null ? 'SpiralGrade' : '',
      sous: s && s.notes ? { Centering: s.notes.centrage, Corners: s.notes.coins, Edges: s.notes.bords, Surface: s.notes.surface } : null, defauts: s && s.notes && s.notes.defauts ? s.notes.defauts.map(d => d.texte).slice(0, 3) : [], annee: parseInt(x.champs.saison, 10) || '', rarete: '' };
  }).filter(c => c.imgs.length);
  // the game catalogues of these cards give the wrong answers: fetched once when online, then kept
  try { await Promise.all([...new Set(cartes.map(c => c.cat).filter(Boolean))].map(c => assurerCategorie(c).catch(() => false))); indexer(); } catch (e) {}
  return { cartes, leurres };
}
/* Wrong answers: other values of the same field, same category first (library, built-in catalogue, game catalogues). */
function leurres(cat, champ, exclu, n = 3, cartes = []) {
  const vu = new Set([norm(exclu)]), out = [], prends = v => { v = String(v ?? '').trim(); const k = norm(v); if (!v || vu.has(k)) return; vu.add(k); out.push(v); };
  const melange = L => { for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; };
  const de = { nom: e => (e.c.joueurs || [])[0], saison: e => e.s.saison || e.an, annee: e => e.an, serie: e => e.s.nom || e.s.libelle, numero: e => e.c.numero, variante: e => e.c.section, rarete: e => e.c.rarete };
  const pool = [];
  melange(cartes.filter(c => !cat || c.cat === cat).map(c => c[champ])).forEach(v => pool.push(v));
  melange(catIndex.filter(e => !cat || e.cat === cat).slice(0, 4000)).slice(0, 300).forEach(e => pool.push(de[champ](e)));
  for (const F of FICHIERS) {
    const P = F.produits; if (cat && !P.some(p => p.categorie === cat)) continue;
    for (let k = 0; k < 300 && F.cartes.length; k++) {
      const i = Math.floor(Math.random() * F.cartes.length), r = F.cartes[i], p = P[r[0]]; if ((cat && p.categorie !== cat) || p.edition === 'Asian') continue;
      pool.push(champ === 'nom' ? r[3] : champ === 'saison' ? (p.saison || p.annee) : champ === 'annee' ? p.annee : champ === 'serie' ? p.nom : champ === 'numero' ? r[2] : champ === 'rarete' ? (r[6] != null && F.raretes ? (F.raretes[r[6]] || {}).nom : null) : (p.sections[r[1]] || {}).nom);
    }
  }
  for (const v of (cat ? pool : melange(pool))) { prends(v); if (out.length >= n) break; }
  if (out.length < n && cat) for (const v of leurres('', champ, exclu, n * 3, cartes)) { prends(v); if (out.length >= n) break; } // not enough in this category
  return out;
}

/* Cards of the game catalogues whose picture may be shown in games (official open sources): Pokémon (TCGdex), Magic (Scryfall). */
const JEUX_IMAGES = { 'Pokémon': 'pokemon', 'Magic: The Gathering': 'magic' };
async function jeuxCatalogue(cats, n) {
  cats = (cats && cats.length ? cats : Object.keys(JEUX_IMAGES)).filter(c => JEUX_IMAGES[c]);
  await Promise.all(cats.map(c => assurerCategorie(c).catch(() => false))); indexer();
  const out = [];
  for (let k = 0; k < n * 8 && out.length < n; k++) {
    const cat = cats[Math.floor(Math.random() * cats.length)], F = FICHIERS.find(d => d.source === JEUX_IMAGES[cat]); if (!F || !F.cartes.length) continue;
    const i = Math.floor(Math.random() * F.cartes.length), r = F.cartes[i], p = F.produits[r[0]];
    if (p.edition === 'Asian' || (p.langues && !p.langues.includes('en')) || !r[3] || !p.annee) continue;
    const ra = r[6] != null && F.raretes ? F.raretes[r[6]] : null;
    out.push({ id: `${p.id}:${r[2]}`, cat, nom: r[3], serie: p.nom, annee: p.annee, saison: String(p.annee), numero: r[2], total: p.total_imprime || null, rarete: ra ? ra.nom : '', variante: '',
      source: JEUX_IMAGES[cat], setId: String(p.id).replace(/^[a-z]+-/, ''), code: p.code || '' });
  }
  return out;
}

window.App = { brancherSuggestions, nomsJoueurs, jeuxDonnees, jeuxCatalogue, JEUX_IMAGES,
  aCertifier: null, onglet,
  async scanEnregistre(rec, exId) {
    await rechargerSiLibere(); indexer();
    let x = null; try { x = await creerDepuisScan(rec, exId, rec.champs.possede !== false); } catch (e) { console.error(e); }
    App.aCertifier = null;
    if (x) { onglet('library'); ouvrirEx(x.id); } else onglet('scan');
  },
  async preremplir(exId) {
    const x = await DB.get(exId, 'exemplaires'); if (!x) return;
    const m = { '#fCat': 'categorie', '#fJoueur': 'joueur', '#fSaison': 'saison', '#fSerie': 'serie', '#fNumero': 'numero', '#fVariante': 'variante' };
    for (const [id, k] of Object.entries(m)) if (x.champs[k] && !$(id).value) $(id).value = x.champs[k];
    $('#fStatut').value = x.possede ? 'In my cards' : 'Watchlist (not mine)';
    majLigue('#fCat', '#fLigue', '#fLigueBloc'); if (x.champs.ligue && !$('#fLigue').value) $('#fLigue').value = x.champs.ligue;
  },
  trouverRef, indexer, liberer, assurerCategorie, majLigue, suggererLigue
};
/* Learn: key figures. Catalogues and signatures are the app's; scans and library are this phone's (shared figures come with the server). */
async function renderStats() {
  const el = document.getElementById('lStats'); if (!el) return;
  const f = n => Number(n || 0).toLocaleString('en');
  let cats = [], sig = [];
  try { cats = await listeCatalogues(); } catch (e) {}
  try { sig = (await (await fetch('donnees/signatures.json')).json()).signatures || []; } catch (e) {}
  const C = CAT() || {}, propres = FICHIERS.filter(d => !cats.some(c => c.source === d.source));
  const nCartes = cats.reduce((a, c) => a + (c.cartes || 0), 0) + (C.cartes || []).length + propres.reduce((a, d) => a + (d.cartes || []).length, 0);
  const nSets = cats.reduce((a, c) => a + (c.series || 0), 0) + (C.series || []).length + propres.reduce((a, d) => a + (d.produits || []).length, 0);
  const { ex, sc } = await charger(), scans = Object.values(sc), nCert = ex.filter(x => certifie(x, sc)).length;
  const athletes = new Set(sig.map(s => s.nom)).size, sports = new Set(sig.map(s => s.sport)).size;
  const vis = window.Vision ? Object.values(Vision.charges()).reduce((a, b) => a + b, 0) : 0;
  const tuile = (n, t, cls) => `<div${cls ? ` class="${cls}"` : ''}><b>${n}</b><span>${t}</span></div>`;
  el.innerHTML = tuile(f(nCartes), `cards in the catalogues, across ${f(nSets)} sets`, 'large')
    + tuile(f(cats.length), 'card games with a full catalogue')
    + tuile(f(sig.length), `signatures of ${f(athletes)} athletes, ${f(sports)} sports`)
    + (vis ? tuile(f(vis), 'reference pictures for recognition on this phone', 'large') : '')
    + tuile(f(scans.length), 'scans on this phone')
    + tuile(f(ex.length), `cards in your library${nCert ? `, ${f(nCert)} certified` : ''}`);
}
document.addEventListener('change', e => {
  if (e.target.id === 'fCat') majLigue('#fCat', '#fLigue', '#fLigueBloc');
  if (e.target.id === 'aCat') majLigue('#aCat', '#aLigue', '#aLigueBloc');
});
['#fSerie', '#aSerie'].forEach(id => { const el = $(id); if (el) el.addEventListener('change', () => id === '#fSerie' ? suggererLigue('#fCat', '#fLigue', '#fLigueBloc', el.value, '') : suggererLigue('#aCat', '#aLigue', '#aLigueBloc', el.value, '')); });
{ const f = $('#fiche'); if (f) new MutationObserver(() => { if (!f.hidden) majLigue('#fCat', '#fLigue', '#fLigueBloc'); }).observe(f, { attributes: true, attributeFilter: ['hidden'] }); }
document.addEventListener('DOMContentLoaded', async () => {
  const debut = () => onglet('scan'); // the app always opens on Scan, its centre
  await chargerTopps();
  // picture fingerprints saved earlier on this phone
  try { if (window.Vision) for (const o of (await DB.tout('donnees')).filter(o => String(o.id).startsWith('empreintes-') && o.json)) Vision.charger(JSON.parse(o.json)); } catch (e) { console.error(e); }
  for (let i = 0; i < 20 && !indexer(); i++) await new Promise(r => setTimeout(r, 150));
  try { await migrer(); } catch (e) { console.error(e); }
  try { if (window.Ligues) for (const x of await tous('exemplaires')) { const m = Ligues.migrer(x.champs.categorie); if (m) { x.champs.categorie = m[0]; if (m[1] && !x.champs.ligue) x.champs.ligue = m[1]; await DB.put(x, 'exemplaires'); } } } catch (e) { console.error(e); }
  debut();
});
/* ---------- Player / character page, set page, binders ---------- */
/* One page per player or character: the name before a comma or bracket ("Son Goku, the Awakened" → Son Goku), plus common nicknames. */
const ALIAS = { goku: 'son goku', kakarot: 'son goku', gohan: 'son gohan', goten: 'son goten', freezer: 'frieza', lebron: 'lebron james', 'king james': 'lebron james', wemby: 'victor wembanyama', kobe: 'kobe bryant', 'steph curry': 'stephen curry', mj: 'michael jordan', cr7: 'cristiano ronaldo' };
/* Forms of the same character count as one (SS Son Goku, SS4 Son Goku, Xeno Son Goku → Son Goku). Placeholder names ("Card N°12") are not characters. */
const FORME = /^(?:(?:ss|ssj)\d?|ssb|ssg|ssgss|super saiyan(?: god| blue)?(?: \d)?|xeno|golden|ui|ultra instinct|mastered ultra instinct|great ape|kid|young|child|mini|god)\s+/;
const cleNom = n => { let k = norm(String(n || '').split(/,|\(| \/ /)[0]); if (/^card n/.test(k)) return ''; for (let i = 0; i < 3 && FORME.test(k); i++) k = k.replace(FORME, ''); return ALIAS[k] || k; };
const typesRef = r => { const t = norm([r.section, (r.variantes || []).join(' '), r.numerotation].join(' ')); return { rc: !!r.rc || rookieSaison(r), auto: /auto|signature|signed/.test(t), relic: /patch|relic|memorabilia|jersey|material|swatch/.test(t), num: /\/ ?\d+|numbered|serial/.test(t) || !!r.numerotation, parallel: /parallel|refractor|holo|foil|shimmer|wave|mojo|cracked ice/.test(t) }; };
const TYPES_REF = TYPES_LIB.filter(([k]) => k !== 'trade');
async function possessions() {
  const ex = await tous('exemplaires'), su = await tous('suivis');
  return { mien: new Set(ex.filter(x => x.possede && x.carte_ref).map(x => x.carte_ref)), suivi: new Set(su.filter(w => w.cible_type === 'carte').map(w => w.cible_id)) };
}
const ligneRefP = (r, P) => ligneRef(r, P.suivi.has(r.id)).replace('<br>', `<br>${P.mien.has(r.id) ? '<span class="badge b-cert">In my cards</span>' : ''}`);
let jEtat = null;
function cartesJoueur(nom) {
  const k = cleNom(nom); if (!k) return [];
  const vu = new Set();
  return chercherCatalogue(k, 20000).filter(x => { if (vu.has(x.c.id)) return false; vu.add(x.c.id); return [...(x.c.joueurs || []), ...Object.values(x.c.noms || {})].some(p => cleNom(p) === k); });
}
async function ouvrirJoueur(nom, garder) {
  indexer(); libererUrls();
  if (!garder) jEtat = { nom, L: cartesJoueur(nom), vue: '', an: '', fab: '', set: '', types: new Set(), max: 60 };
  const J = jEtat, P = await possessions(), L = J.L;
  if (!J.dispo) { J.dispo = {}; for (const x of L) { const t = typesRef(x.c); for (const k in t) if (t[k]) J.dispo[k] = true; } }
  const ans = [...new Set(L.map(x => x.an).filter(Boolean))].sort((a, b) => b - a), fabs = [...new Set(L.map(x => x.fab).filter(Boolean))].sort(), sets = [...new Map(L.map(x => [x.c.serie_id, x.s.libelle || x.s.nom])).entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  const F = L.filter(x => (!J.an || x.an === +J.an) && (!J.fab || x.fab === J.fab) && (!J.set || x.c.serie_id === J.set) && (!J.types.size || (() => { const t = typesRef(x.c); return [...J.types].every(k => t[k]); })())
    && (!J.vue || (J.vue === 'mine' ? P.mien.has(x.c.id) : J.vue === 'missing' ? !P.mien.has(x.c.id) : P.suivi.has(x.c.id))))
    .sort((a, b) => (b.an || 0) - (a.an || 0) || String(a.s.libelle).localeCompare(String(b.s.libelle)));
  const nMien = L.filter(x => P.mien.has(x.c.id)).length, nRc = L.filter(x => typesRef(x.c).rc).length, nom0 = (L[0] && (L[0].c.joueurs || [])[0] && cleNom(L[0].c.joueurs[0]) === cleNom(nom)) ? String(L[0].c.joueurs[0]).split(/,|\(/)[0].trim() : nom;
  const opt = (v, vals, lib, tout) => `<option value="">${tout}</option>` + vals.map(o => { const [val, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}"${String(val) === String(v) ? ' selected' : ''}>${esc(lib ? lib(l) : l)}</option>`; }).join('');
  $('#joueurFiche').innerHTML = `<div class="tete"><button type="button" class="retour rond" data-retour aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button></div>
   <h1>${esc(nom0)}</h1>
   <div class="chiffres"><div><b>${L.length}</b><span>cards</span></div><div class="c2"><b>${nMien}</b><span>in my cards</span></div>${nRc ? `<div class="c3"><b>${nRc}</b><span>rookie cards</span></div>` : `<div class="c3"><b>${sets.length}</b><span>sets</span></div>`}</div>
   <p class="small">${sets.length} sets${ans.length ? ` · ${ans[ans.length - 1]}–${ans[0]}` : ''}</p>
   <div class="seg" id="jVue" role="group" aria-label="Show">${[['', 'All'], ['mine', 'Mine'], ['missing', 'Missing'], ['watch', 'Watchlist']].map(([v, l]) => `<button type="button" data-jv="${v}" aria-pressed="${J.vue === v}">${l}</button>`).join('')}</div>
   <div class="g3" style="margin-top:10px"><div><label for="jAn">Year</label><select id="jAn">${opt(J.an, ans, null, 'All')}</select></div><div><label for="jFab">Maker</label><select id="jFab">${opt(J.fab, fabs, null, 'All')}</select></div><div><label for="jSet">Set</label><select id="jSet">${opt(J.set, sets, null, 'All')}</select></div></div>
   <div class="chips typesJ" role="group" aria-label="Card type">${TYPES_REF.filter(([k]) => J.types.has(k) || J.dispo[k]).map(([k, l]) => `<button type="button" data-jt="${k}" aria-pressed="${J.types.has(k)}">${l}</button>`).join('')}</div>
   <p class="small">${F.length} ${F.length === 1 ? 'card' : 'cards'}</p>
   <div class="liste">${F.slice(0, J.max).map(x => ligneRefP(x.c, P)).join('') || '<p class="small">No card matches.</p>'}</div>
   ${F.length > J.max ? '<div class="barre"><button type="button" id="jPlus" style="width:100%">Show more</button></div>' : ''}`;
  const R = () => ouvrirJoueur(nom, true);
  $('#jAn').onchange = e => { J.an = e.target.value; R(); }; $('#jFab').onchange = e => { J.fab = e.target.value; R(); }; $('#jSet').onchange = e => { J.set = e.target.value; R(); };
  $('#jVue').onclick = e => { const b = e.target.closest('[data-jv]'); if (b) { J.vue = b.dataset.jv; R(); } };
  $('#joueurFiche .typesJ').onclick = e => { const b = e.target.closest('[data-jt]'); if (!b) return; J.types.has(b.dataset.jt) ? J.types.delete(b.dataset.jt) : J.types.add(b.dataset.jt); R(); };
  if ($('#jPlus')) $('#jPlus').onclick = () => { J.max += 60; R(); };
  if (!garder) onglet('joueur', true);
}
/* A set: every card, what I have and what is missing. Sections (base, inserts…) can be picked. */
function cartesSet(sid) {
  const pp = prodParId[sid];
  if (pp) { const { F, pi } = pp, o = []; for (let i = F.debut[pi]; i >= 0 && i < F.cartes.length && F.cartes[i][0] === pi; i++) o.push(entree(F, i)); return o; }
  return catIndex.filter(x => x.c.serie_id === sid);
}
let sEtat = null;
async function ouvrirSet(sid, garder) {
  indexer();
  if (!garder) sEtat = { sid, L: cartesSet(sid), vue: 'missing', sec: '', max: 80 };
  const S = sEtat, P = await possessions(), se = serieParId[sid] || {};
  const secs = [...new Set(S.L.map(x => x.c.section).filter(Boolean))];
  const base = S.sec ? S.L.filter(x => x.c.section === S.sec) : S.L, n = base.filter(x => P.mien.has(x.c.id)).length;
  const F = base.filter(x => S.vue === 'mine' ? P.mien.has(x.c.id) : S.vue === 'missing' ? !P.mien.has(x.c.id) : true);
  $('#setFiche').innerHTML = `<div class="tete"><button type="button" class="retour rond" data-retour aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button></div>
   <h1>${esc(se.libelle || se.nom || sid)}</h1>
   <p><b>${n} / ${base.length}</b> cards${S.sec ? ` in ${esc(titre(S.sec))}` : ''} · ${base.length ? Math.round(n * 100 / base.length) : 0} %</p>
   <div class="jaugeSet"><i style="width:${base.length ? (n * 100 / base.length).toFixed(1) : 0}%"></i></div>
   ${secs.length > 1 ? `<label for="sSec">Section</label><select id="sSec"><option value="">Whole set</option>${secs.map(v => `<option${v === S.sec ? ' selected' : ''} value="${esc(v)}">${esc(titre(v))}</option>`).join('')}</select>` : ''}
   <div class="seg" id="sVue" role="group" aria-label="Show" style="margin-top:10px">${[['missing', 'Missing'], ['mine', 'Mine'], ['', 'All']].map(([v, l]) => `<button type="button" data-sv="${v}" aria-pressed="${S.vue === v}">${l}</button>`).join('')}</div>
   <div class="liste" style="margin-top:10px">${F.slice(0, S.max).map(x => ligneRefP(x.c, P)).join('') || `<p class="small">${S.vue === 'missing' ? 'Nothing missing: complete!' : 'No card yet.'}</p>`}</div>
   ${F.length > S.max ? '<div class="barre"><button type="button" id="sPlus" style="width:100%">Show more</button></div>' : ''}`;
  const R = () => ouvrirSet(sid, true);
  if ($('#sSec')) $('#sSec').onchange = e => { S.sec = e.target.value; R(); };
  $('#sVue').onclick = e => { const b = e.target.closest('[data-sv]'); if (b) { S.vue = b.dataset.sv; R(); } };
  if ($('#sPlus')) $('#sPlus').onclick = () => { S.max += 80; R(); };
  if (!garder) onglet('set', true);
}
/* Binders: a name list on each of my cards (x.classeurs); empty binders kept on the phone. */
const classeursVides = () => { try { return JSON.parse(localStorage.getItem('classeurs') || '[]'); } catch (e) { return []; } };
const garderClasseurs = L => { try { localStorage.setItem('classeurs', JSON.stringify([...new Set(L)].sort())); } catch (e) {} };
let bClasseur = '';
async function renderClasseurs(mine) {
  // sets in progress: every set where I have at least one identified card
  const parSet = new Map(); mine.forEach(x => { const r = x.carte_ref && getRef(x.carte_ref); if (r) parSet.set(r.serie_id, (parSet.get(r.serie_id) || new Set()).add(r.id)); });
  const sets = [...parSet].map(([sid, ids]) => { const tot = cartesSet(sid).length; return { sid, n: ids.size, tot, lib: (serieParId[sid] || {}).libelle || sid }; }).filter(o => o.tot).sort((a, b) => b.n / b.tot - a.n / a.tot);
  const noms = [...new Set([...classeursVides(), ...mine.flatMap(x => x.classeurs || [])])].sort();
  const nb = c => mine.filter(x => (x.classeurs || []).includes(c)).length;
  $('#bListe').innerHTML = `<h2 class="titreGroupe">My binders</h2>
   <div class="lignes">${noms.map(c => `<button type="button" class="ligne" data-classeur="${esc(c)}"><div><b>${esc(c)}</b><span>${nb(c)} ${nb(c) === 1 ? 'card' : 'cards'}</span></div><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`).join('')}
    <form class="ligne" id="bNouveau" style="display:flex"><input id="bNouveauNom" maxlength="40" placeholder="New binder (team, season, theme…)" aria-label="New binder name" style="flex:1;margin:0"><button type="submit" class="petit">Create</button></form></div>
   <p class="small">Add a card to a binder from its page (Details). Sharing a binder comes with public collections.</p>
   <h2 class="titreGroupe">Sets in progress</h2>
   ${''}${sets.length ? `<div class="lignes">${sets.map(o => `<button type="button" class="ligne" data-set="${esc(o.sid)}"><div><b>${esc(o.lib)}</b><span>${o.n} / ${o.tot} cards</span><span class="jaugeSet"><i style="width:${(o.n * 100 / o.tot).toFixed(1)}%"></i></span></div><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`).join('')}</div>` : '<p class="small">Sets appear here once your cards are identified.</p>'}
   <h2 class="titreGroupe">Collectors' rankings <span class="bientot">· coming soon</span></h2><p class="small">With public collections: the collectors who scanned the most cards today, this week and this month.</p>`;
  $('#bNouveau').onsubmit = e => { e.preventDefault(); const v = $('#bNouveauNom').value.trim(); if (!v) return; garderClasseurs([...classeursVides(), v]); renderBiblio(); };
}
document.addEventListener('click', e => {
  const j = e.target.closest('[data-joueur]'); if (j) { e.preventDefault(); return ouvrirJoueur(j.dataset.joueur); }
  const st = e.target.closest('[data-set]'); if (st) { e.preventDefault(); return ouvrirSet(st.dataset.set); }
  const c = e.target.closest('[data-classeur]'); if (c) { bClasseur = c.dataset.classeur; bVue = 'mine'; document.querySelectorAll('#bVue [data-v]').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === 'mine')); return renderBiblio(); }
  if (e.target.closest('#bClasseurOff')) { bClasseur = ''; return renderBiblio(); }
});

/* ---------- Market: Buy / Trade and the release calendar (sorties.json, updated by us; sorties.ics = calendar subscription) ---------- */
let SORTIES = null;
async function chargerSorties(frais) {
  try { const r = await fetch('sorties.json' + (frais ? '?t=' + Date.now() : ''), { cache: frais ? 'reload' : 'default' }); if (r.ok) SORTIES = await r.json(); } catch (e) {}
  return SORTIES;
}
const MOIS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const aVenir = () => { const auj = new Date().toISOString().slice(0, 10); return ((SORTIES || {}).sorties || []).filter(s => s.date >= auj).sort((x, y) => x.date.localeCompare(y.date)); };
const ligneSortie = s => { const [y, m, d] = s.date.split('-'); const jours = Math.round((new Date(s.date) - new Date(new Date().toISOString().slice(0, 10))) / 864e5);
  return `<div class="ligne sortie"><div class="jour"><b>${+d}</b><span>${MOIS[+m - 1]}</span></div><div><b>${esc(s.nom)}</b><span>${esc(s.categorie)} · ${jours === 0 ? 'today' : jours === 1 ? 'tomorrow' : 'in ' + jours + ' days'}</span></div><button type="button" class="petit" data-agenda="${esc(s.date + '|' + s.nom)}" aria-label="Add ${esc(s.nom)} to my calendar">Add</button></div>`; };
async function renderSortiesBloc() {
  if (!SORTIES) await chargerSorties(); const L = aVenir(); const z = $('#mSorties'); if (!z) return;
  z.innerHTML = L.length ? `<div class="tetebloc"><h2>Upcoming releases</h2><button type="button" class="lien" data-va="sorties">See all</button></div><div class="lignes">${L.slice(0, 3).map(ligneSortie).join('')}</div>` : '';
}
function icsDe(L) {
  const e = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,');
  const ev = L.map(s => { const j = s.date.replace(/-/g, ''), f = new Date(Date.parse(s.date) + 864e5).toISOString().slice(0, 10).replace(/-/g, '');
    return ['BEGIN:VEVENT', `UID:${j}-${e(s.nom).replace(/\W+/g, '').slice(0, 30)}@spiralgrade`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`, `DTSTART;VALUE=DATE:${j}`, `DTEND;VALUE=DATE:${f}`, `SUMMARY:${e(s.nom)}`, `DESCRIPTION:${e(s.editeur + ' · ' + s.categorie + '. Dates can change.')}`, 'TRANSP:TRANSPARENT', 'END:VEVENT'].join('\r\n'); });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SpiralGrade//Releases//EN', ...ev, 'END:VCALENDAR'].join('\r\n') + '\r\n';
}
async function partagerIcs(L, nom) {
  const b = new Blob([icsDe(L)], { type: 'text/calendar' }), f = new File([b], nom, { type: 'text/calendar' });
  try { if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: 'Card release' }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  const u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = nom; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
async function ouvrirSorties(frais) {
  if (frais || !SORTIES) await chargerSorties(frais);
  const L = aVenir(), cats = [...new Set(L.map(s => s.categorie))].sort(), abo = new URL('sorties.ics', location.href).href.replace(/^https?:/, 'webcal:');
  $('#sortiesFiche').innerHTML = `<div class="tete"><button type="button" class="retour rond" data-retour aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button><h1>Upcoming releases</h1></div>
   <p class="small">${esc((SORTIES || {}).note || '')} Last update: ${esc((SORTIES || {}).maj || '–')}.</p>
   <div class="barre" style="display:grid"><a class="bouton prim" href="${esc(abo)}">Subscribe in my calendar</a><button type="button" id="sAgendaTout">Add all to my calendar (file)</button><button type="button" id="sMaj">Check for updates</button></div>
   <p class="small">Subscribing keeps your calendar up to date by itself. The file adds today's list once.</p>
   ${cats.map(c => `<h2>${esc(c)}</h2><div class="lignes">${L.filter(s => s.categorie === c).map(ligneSortie).join('')}</div>`).join('') || '<p class="small">No release announced yet.</p>'}`;
  $('#sAgendaTout').onclick = () => partagerIcs(L, 'card-releases.ics');
  $('#sMaj').onclick = async () => { $('#sMaj').textContent = 'Checking…'; await ouvrirSorties(true); $('#sMaj').textContent = 'Up to date'; };
  if (!frais) onglet('sorties', true);
}
document.addEventListener('click', e => {
  const g = e.target.closest('[data-agenda]'); if (g) { const [d, ...n] = g.dataset.agenda.split('|'), s = ((SORTIES || {}).sorties || []).find(x => x.date === d && x.nom === n.join('|')); if (s) partagerIcs([s], 'card-release.ics'); return; }
  const v = e.target.closest('[data-va="sorties"]'); if (v) { e.stopPropagation(); return ouvrirSorties(); }
  const m = e.target.closest('#mVue [data-m]'); if (m) { document.querySelectorAll('#mVue [data-m]').forEach(x => x.setAttribute('aria-pressed', x === m)); $('#mTrade').hidden = m.dataset.m !== 'trade'; $('#mBuy').hidden = m.dataset.m !== 'buy';
    if (m.dataset.m === 'trade') tous('exemplaires').then(ex => { const n = ex.filter(x => x.possede && x.echange).length; $('#mMesEchanges').textContent = n ? `You have marked ${n} ${n === 1 ? 'card' : 'cards'} as open to trade.` : 'Mark your cards as "Open to trade" from their page (Details) to be ready.'; }); }
}, true);

/* ---------- Several copies of one card ---------- */
async function ouvrirGroupe(cle) {
  libererUrls();
  const { ex, sc } = await charger(), C = ex.filter(x => x.possede && (x.carte_ref || x.id) === cle); if (!C.length) return retour();
  if (C.length === 1) return ouvrirEx(C[0].id);
  const r = C[0].carte_ref && getRef(C[0].carte_ref);
  const lignes = C.map(x => { const s = sc[x.dernier_scan], cert = certifie(x, sc), img = (s && s.mini && s.mini[0]) || (x.mini && x.mini[0]);
    return `<button type="button" class="carte" data-ex="${esc(x.id)}">${vign(img, nomEx(x))}<span><b>${esc(etatCopie(x, s, cert))}</b><span class="sous">${esc(x.origine === 'catalogue' ? 'Added from the Market' : x.origine === 'rapide' ? 'Quick add (photos)' : 'Scanned')} · ${esc(String(x.cree).slice(0, 10))}</span></span>${cert ? `<span class="note">${esc(noteScan(s))}</span>` : '<span class="note vide">–</span>'}</button>`; }).join('');
  $('#groupeFiche').innerHTML = `<div class="tete"><button type="button" class="retour rond" data-retour aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button></div>
   <h1>${esc(nomEx(C[0]) || (r ? (r.joueurs || []).join(', ') : 'Card'))}</h1><p>${esc(r ? libelleRef(r) : C[0].champs.serie || '')}</p>
   <p><b>${C.length} copies</b> · ${C.filter(x => certifie(x, sc)).length} certified · ${C.filter(x => x.officiel).length} officially graded</p>
   <div class="liste">${lignes}</div>
   <div class="barre"><button type="button" id="gAjout">Add a raw copy</button>${r ? `<button type="button" data-ref="${esc(r.id)}">Card page</button>` : ''}</div>
   <p class="small">Open a copy to scan it, add its official grade or remove it.</p>`;
  $('#gAjout').onclick = async () => { const x0 = C[0]; await DB.put({ id: uid('x'), cree: new Date().toISOString(), modifie: new Date().toISOString(), origine: 'catalogue', possede: true, carte_ref: x0.carte_ref, ident: x0.ident, champs: { ...x0.champs, notes: '' }, scans: [], photos: [], mini: [], officiel: null, prix_paye: '', lieu: '', valeur: null, classeurs: x0.classeurs || [] }, 'exemplaires'); rafraichir = true; await ouvrirGroupe(cle); rafraichir = false; };
  onglet('groupe', true);
}
/* My own photo of a catalogue card (cropped to the card), best copy first. */
async function photoPerso(refId) {
  const { ex, sc } = await charger(), C = ex.filter(x => x.possede && x.carte_ref === refId);
  C.sort((p, q) => (certifie(q, sc) - certifie(p, sc)));
  for (const x of C) { const s = sc[x.dernier_scan]; if (s && s.images && s.images.length) return { recto: await recadrer(s.images[0]), verso: s.images[1] ? await recadrer(s.images[1]) : null }; if (x.photos && x.photos.length) return { recto: x.photos[0], verso: x.photos[1] || null }; }
  return null;
}
document.addEventListener('click', e => { const g = e.target.closest('[data-groupe]'); if (g) { e.stopPropagation(); ouvrirGroupe(g.dataset.groupe); } }, true);

/* Not identified, but the number and set size were read ("021/103"): every card printed with them, in every catalogue
   and edition (a Japanese Pikachu and an English Magmortar can share 021/103). The owner picks the right one. */
function candidatsNumero(num) {
  const { n, total } = numCle(num); if (!n || !total) return '';
  const L = parNumero(n).filter(o => { const p = o.s.produit || {}; return String(p.total_imprime || '') === total || (p.sections || []).some(sc => String(sc.total || '') === total) || String(o.s.total || '') === total; }).slice(0, 8);
  if (!L.length) return '';
  return `<h2>Is it one of these?</h2><p class="small">Cards numbered ${esc(n)}/${esc(total)} in our catalogues, every language. Tap the right one.</p><div class="liste">${L.map(o => `<button type="button" class="carte" data-action="lier" data-id="${esc(o.c.id)}"><span class="vign">card</span><span><b>${esc((o.c.joueurs || []).join(', '))}</b><span class="sous">${esc(libelleRef(o.c))}</span></span></button>`).join('')}</div>`;
}

})();

/* Nickname for the rankings: the only personal detail asked, with the email when online accounts come */
(() => {
  const el = document.getElementById('pseudo'); if (!el) return;
  try { el.value = localStorage.getItem('pseudo') || ''; } catch (e) {}
  el.addEventListener('change', () => {
    const v = el.value.trim();
    if (v && !/^[\p{L}\p{N}_.\- ]{3,20}$/u.test(v)) { document.getElementById('pseudoInfo').textContent = '3 to 20 letters, numbers, spaces, - _ or .'; return; }
    try { v ? localStorage.setItem('pseudo', v) : localStorage.removeItem('pseudo'); } catch (e) {}
    document.getElementById('pseudoInfo').textContent = v ? 'Saved.' : 'Removed.';
  });

})();
