/* Card capture, "face scan" style: flat overview, 4 corners close up, 4 edges close up, a circle with the lamp,
   flip, then assembly without glare and a grading summary. Offline batch exported as a .zip.
   No video is recorded or sent anywhere. */
{
const APP_VERSION = 'v11.61';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TYPES = {
  carte: { nom: 'Card', ratio: 0.714, faces: ['recto', 'verso'], libFaces: ['Front', 'Back'], sortie: [1400, 1960] },
  boitier: { nom: 'PSA slab', ratio: 0.617, faces: ['face', 'dos'], libFaces: ['Front', 'Back'], sortie: [1400, 2270] }
};
const R = { taille: 720, periode: 120, stab: 0.012, stabCercle: 0.03, netMin: 22, plat: 0.018, tickMin: 0.022, tickMax: 0.13, ticks: 16, secteurs: 8, finTicks: 16, minTicks: 10, platRequis: 8, stabPlat: 0.005, coinPlats: 3, bordPlats: 3, rasMin: 22, rasMax: 45, rasPlats: 3 };
const RAS_DIRS = [Math.PI, 0, -Math.PI / 2, Math.PI / 2], NOMS_RAS = ['left', 'right', 'top', 'bottom']; // low-angle light: phone tilted toward each side
const NOMS_COINS = ['top left', 'top right', 'bottom right', 'bottom left'];
const NOMS_BORDS = ['top', 'right', 'bottom', 'left'];
const SX = [1, -1, -1, 1], SY = [1, 1, -1, -1]; // card side seen from each corner
const lireOpt = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v === '1'; } catch (e) { return d; } };
const modeTest = () => lireOpt('modeTest', false); // test mode: all the views (Standard + Deep + Pro) and the raw photos
const guidesActifs = () => lireOpt('guides', true);
const proActif = () => modeTest() || lireOpt('scanPro', false);
const approfondi = () => modeTest() || lireOpt('approfondi', false);
/* phone tilt from the gyroscope (0° = flat above the card, 90° = upright): the card is no longer recognisable from very low angles */
let inclinaison = null, inclHist = [];
function suivreInclinaison(e) { if (e.beta == null) return; const b = e.beta * Math.PI / 180, g = (e.gamma || 0) * Math.PI / 180;
  inclinaison = Math.acos(Math.max(-1, Math.min(1, Math.cos(b) * Math.cos(g)))) * 180 / Math.PI; inclHist.push([Date.now(), inclinaison]); while (inclHist.length > 30) inclHist.shift(); }
async function demanderOrientation() {
  try { if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') { const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') return false; }
    window.removeEventListener('deviceorientation', suivreInclinaison); window.addEventListener('deviceorientation', suivreInclinaison); return true; } catch (e) { return false; }
}
const diagActif = () => modeTest() || lireOpt('diag', true);
let type = 'carte', flux = null, piste = null, boucle = null, enCours = false, lampeDispo = false, lampe = false;
let S = null; // scan in progress
let camInfo = null; // what the camera can do, measured when it opens (no need to ask the phone model)

/* ---------- Local storage (IndexedDB) ---------- */
const DB = {
  db: null,
  /* v2 stores: cartes = scans (unchanged), exemplaires = the user's physical cards, suivis = watchlist, prix = market prices (empty until a price source is chosen) */
  async ouvrir() { if (this.db) return this.db; this.db = await new Promise((ok, ko) => { const r = indexedDB.open('capture-cartes', 3); r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('cartes')) d.createObjectStore('cartes', { keyPath: 'id' }); if (!d.objectStoreNames.contains('exemplaires')) d.createObjectStore('exemplaires', { keyPath: 'id' }); if (!d.objectStoreNames.contains('suivis')) d.createObjectStore('suivis', { keyPath: 'id' }); if (!d.objectStoreNames.contains('prix')) d.createObjectStore('prix', { keyPath: 'id' }); if (!d.objectStoreNames.contains('donnees')) d.createObjectStore('donnees', { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }); return this.db; },
  async tx(mode, fn, magasin = 'cartes') { const db = await this.ouvrir(); return new Promise((ok, ko) => { const t = db.transaction(magasin, mode), r = fn(t.objectStore(magasin)); t.oncomplete = () => ok(r && r.result); t.onerror = () => ko(t.error); }); },
  put(o, m) { return this.tx('readwrite', s => s.put(o), m); }, tout(m) { return this.tx('readonly', s => s.getAll(), m); },
  get(id, m) { return this.tx('readonly', s => s.get(id), m); }, suppr(id, m) { return this.tx('readwrite', s => s.delete(id), m); }
};
window.DB = DB;

/* ---------- Catalogue (offline) ---------- */
let CAT = { joueurs: [], series: [] }, joueurParNom = {};
fetch('catalogue.json').then(r => r.json()).then(c => {
  CAT = c; joueurParNom = Object.fromEntries(c.joueurs.map(j => [j.nom.toLowerCase(), j]));
  $('#dlJoueurs').innerHTML = c.joueurs.map(j => `<option value="${esc(j.nom)}">`).join('');
  $('#dlSeries').innerHTML = [...new Set(c.series.map(s => s.nom))].sort().map(n => `<option value="${esc(n)}">`).join('');
}).catch(() => {});

/* ---------- Home and batch ---------- */
const fmt = v => v == null ? '—' : String(v);
const reseau = () => { document.querySelectorAll('.reseau').forEach(e => { e.innerHTML = navigator.onLine ? '' : '<span class="wait">offline</span>'; }); };
addEventListener('online', reseau); addEventListener('offline', reseau); reseau();
/* Category chosen on the home screen (remembered): it guides the card reading, the expected size and the form. */
const PROFILS = {
  // labels and examples per kind of card: [label, example]; null hides the field
  pokemon: { nom: ['Pokémon', 'Hoopa ex'], an: ['Year', '2023'], num: ['Number', '098/182'], marque: null, serie: ['Set', 'Paradox Rift'], insert: ['Rarity', 'Illustration Rare'], equipe: null, variante: ['Finish / edition', 'Holo, Reverse holo, 1st edition'], tirage: false, langue: true, format: [63, 88] },
  magic: { nom: ['Card name', 'Black Lotus'], an: ['Year', '1993'], num: ['Collector number', '232/287'], marque: null, serie: ['Set', 'Alpha'], insert: ['Rarity', 'Rare, Mythic'], equipe: null, variante: ['Finish', 'Foil, Etched, Showcase'], tirage: false, langue: true, format: [63, 88] },
  yugioh: { nom: ['Card name', 'Blue-Eyes White Dragon'], an: ['Year', '2002'], num: ['Set code', 'LOB-EN001'], marque: null, serie: ['Set', 'Legend of Blue Eyes'], insert: ['Rarity', 'Ultra Rare'], equipe: null, variante: ['Edition', '1st Edition, Unlimited'], tirage: false, langue: true, format: [59, 86] },
  tcg: { nom: ['Card name', 'Monkey D. Luffy'], an: ['Year', '2024'], num: ['Number', 'OP01-024'], marque: null, serie: ['Set', 'Romance Dawn'], insert: ['Rarity', 'Secret Rare'], equipe: null, variante: ['Finish / art', 'Alternate art, Foil'], tirage: false, langue: true, format: [63, 88] },
  sport: { nom: ['Player', 'Victor Wembanyama'], an: ['Season / year', '2023-24'], num: ['Card number', '13'], marque: ['Maker', 'Panini'], serie: ['Set / product', 'Phoenix'], insert: ['Insert set', 'Instant Phenom (empty = base)'], equipe: ['Team', 'San Antonio Spurs'], variante: ['Parallel', 'Silver, Teal, Gold'], tirage: true, langue: false, format: [63.5, 88.9] },
  autre: { nom: ['Character or subject', 'Spider-Man'], an: ['Year', '1990'], num: ['Card number', '12'], marque: ['Maker', 'Impel'], serie: ['Set', 'Marvel Universe'], insert: ['Insert set', 'Hologram'], equipe: null, variante: ['Variant', 'Foil'], tirage: true, langue: false, format: null }
};
/* Card games other than Pokémon, Magic and Yu-Gi-Oh! ('Disney' kept for cards saved before it became 'Disney Lorcana'). */
const TCG = ['Digimon', 'Disney', 'Disney Lorcana', 'Dragon Ball', 'Flesh and Blood', 'Gundam', 'Naruto (Kayou)', 'One Piece', 'Riftbound', 'Saint Seiya', 'Star Wars: Unlimited', 'Union Arena', 'Weiss Schwarz', 'Other TCG'];
const profilDe = c => !c ? null : c === 'Pokémon' ? 'pokemon' : c.startsWith('Magic') ? 'magic' : c.startsWith('Yu-Gi-Oh') ? 'yugioh'
  : TCG.includes(c) ? 'tcg'
  : ['Marvel / comics', 'Star Wars', 'Movies and TV', 'Other non-sport'].includes(c) ? 'autre' : 'sport';
function appliquerProfil(c) {
  const P = PROFILS[profilDe(c) || 'sport'];
  for (const [k, bloc] of [['marque', '#bMarque'], ['equipe', '#bEquipe']]) { const b = $(bloc); if (b) b.hidden = !P[k]; }
  if ($('#bLangue')) $('#bLangue').hidden = !P.langue;
  for (const [k, id, lab] of [['nom', '#fJoueur', '#lJoueur'], ['an', '#fSaison', '#lSaison'], ['num', '#fNumero', '#lNumero'], ['marque', '#fMarque', '#lMarque'], ['serie', '#fSerie', '#lSerie'], ['insert', '#fInsert', '#lInsert'], ['equipe', '#fEquipe', '#lEquipe'], ['variante', '#fVariante', '#lVariante']]) { if (!P[k]) continue; $(lab).textContent = P[k][0]; $(id).placeholder = P[k][1]; }
  $('#bTirage').hidden = !P.tirage;
}
const categorieAccueil = () => { try { return localStorage.getItem('categorie') || ''; } catch (e) { return ''; } };
$('#hCat').value = categorieAccueil();
$('#hCat').onchange = () => { try { localStorage.setItem('categorie', $('#hCat').value); } catch (e) {} };
$('#fCat').addEventListener('change', () => appliquerProfil($('#fCat').value));
/* What to grade: the card, the card and its autograph, or the autograph only (short signature scan, no 360 Scan). */
let aNoter = (() => { try { return localStorage.getItem('aNoter') || 'carte'; } catch (e) { return 'carte'; } })();
const majNoter = () => {
  document.querySelectorAll('#choixNoter [data-n]').forEach(x => x.setAttribute('aria-pressed', x.dataset.n === aNoter));
  const b = $('#btnScan'); if (b && b.lastChild) b.lastChild.textContent = aNoter === 'auto' ? 'Start autograph scan' : 'Start 360 Scan';
  const et = document.querySelector('#accueil .etapes'); if (et) et.hidden = aNoter === 'auto';
};
document.querySelectorAll('#choixNoter [data-n]').forEach(b => b.onclick = () => { aNoter = b.dataset.n; try { localStorage.setItem('aNoter', aNoter); } catch (e) {} majNoter(); });
majNoter();
document.querySelectorAll('#choixType [data-type]').forEach(b => b.onclick = () => { type = b.dataset.type; document.querySelectorAll('#choixType [data-type]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
const urls = [];
async function renderListe() {
  urls.splice(0).forEach(u => URL.revokeObjectURL(u));
  let L = []; try { L = (await DB.tout()).sort((a, b) => b.cree.localeCompare(a.cree)); } catch (e) { $('#errCam').textContent = 'Phone storage unavailable (private browsing?).'; }
  const nouv = L.filter(c => !c.exporte).length;
  $('#exportScan').hidden = !nouv; $('#nbExportScan').textContent = nouv ? `${nouv} not transferred yet` : '';
  $('#nbLot').textContent = L.length; $('#nbNouv').textContent = L.length ? `${nouv} to transfer` : ''; $('#btnExport').disabled = !nouv; $('#btnExportTout').disabled = !L.length;
  const u = b => { if (!b) return ''; const x = URL.createObjectURL(b); urls.push(x); return x; };
  $('#liste').innerHTML = L.length ? L.map(c => {
    const g = c.notes && (c.notes.finale ?? c.notes.globale ?? c.notes.provisoire?.note);
    return `<div class="item"><img alt="${esc(c.faces[0])}" src="${u(c.mini[0])}">${c.mini[1] ? `<img alt="${esc(c.faces[1])}" src="${u(c.mini[1])}">` : '<span></span>'}<div><b>${esc(c.champs.joueur || 'Unidentified card')}</b><span class="small">${c.brouillon ? '<span class="wait">not assembled · raw images kept</span> · ' : c.incomplet ? '<span class="wait">partial scan</span> · ' : ''}${esc([c.champs.saison, c.champs.serie, c.champs.numero && '#' + c.champs.numero].filter(Boolean).join(' '))}<br>${esc([c.champs.categorie, g != null ? 'estimated grade ' + g : null, c.champs.officiel ? 'official ' + c.champs.officiel : null, c.champs.prix, c.champs.statut].filter(Boolean).join(' · '))}${c.exporte ? ' · <span class="ok">transferred</span>' : ''}</span></div><button type="button" data-suppr="${esc(c.id)}" style="min-height:38px;padding:4px 10px">Remove</button></div>`;
  }).join('') : '<p class="small">No card scanned yet.</p>';
}
$('#liste').addEventListener('click', async e => {
  const b = e.target.closest('[data-suppr]'); if (!b) return;
  if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Confirm'; return; }
  await DB.suppr(b.dataset.suppr); renderListe();
});
/* Which scan level took a raw view. Standard: overview, corners, edges, circle, low-angle light. Deep: side sweep (no equipment). Pro: stand, LED lamp, UV (the LED positions replace the former side lamp step). */
const niveauVue = n => /-pro-/.test(n) ? 'pro' : /-(bal|lampe-cote)/.test(n) ? 'deep' : /-sig/.test(n) ? 'autograph' : 'standard';
/* side-sweep frames are many (about 100 per card) and only used for edge height and warp: exported smaller (export about 2x lighter) */
async function reduireExport(b, cote = 1280, q = 0.72) {
  try { const bmp = await createImageBitmap(b), k = Math.min(1, cote / Math.max(bmp.width, bmp.height));
    if (k >= 1 && b.size < 400000) { bmp.close && bmp.close(); return b; }
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close && bmp.close();
    const r = await new Promise(ok => c.toBlob(ok, 'image/jpeg', q)); c.width = c.height = 0; return r && r.size < b.size ? r : b; } catch (e) { return b; }
}
async function exporter(tout, ids) {
  const L = (await DB.tout()).filter(c => ids ? ids.includes(c.id) : (tout || !c.exporte)); if (!L.length) return false;
  const fichiers = [], cartes = [];
  for (const c of L) {
    const f = {};
    for (const [i, nom] of c.faces.entries()) { const chemin = `cartes/${c.id}/${nom}.jpg`; fichiers.push({ nom: chemin, donnees: c.images[i] }); f[nom] = chemin; }
    for (const [nom, b] of Object.entries(c.surfaces || {})) { const chemin = `cartes/${c.id}/surface-${nom}.jpg`; fichiers.push({ nom: chemin, donnees: b }); f['surface-' + nom] = chemin; }
    for (const [nom, b] of Object.entries(c.coins || {})) { const chemin = `cartes/${c.id}/${nom}.jpg`; fichiers.push({ nom: chemin, donnees: b }); f[nom] = chemin; }
    for (const [nom, b] of Object.entries(c.bords || {})) { const chemin = `cartes/${c.id}/${nom}.jpg`; fichiers.push({ nom: chemin, donnees: b }); f[nom] = chemin; }
    for (const [nom, b] of Object.entries(c.annotes || {})) { const chemin = `cartes/${c.id}/annote-${nom}.jpg`; fichiers.push({ nom: chemin, donnees: b }); f['annote-' + nom] = chemin; }
    if (c.signature && c.signature.photos) for (const x of c.signature.photos) { const chemin = `cartes/${c.id}/${x.nom}.jpg`; fichiers.push({ nom: chemin, donnees: x.blob }); f[x.nom] = chemin; }
    const brut = [];
    const niveaux = {};
    for (const x of c.brut || []) { const chemin = `cartes/${c.id}/brut/${x.nom}`; fichiers.push({ nom: chemin, donnees: /-balayage-/.test(x.nom) ? await reduireExport(x.blob) : x.blob }); brut.push(chemin); niveaux[chemin] = niveauVue(x.nom); }
    if (c.brouillon) { cartes.push({ id: c.id, type: c.type, cree: c.cree, faces: [], fichiers: {}, champs: {}, brouillon: true, diagnostic: c.diag || null, brut, brut_niveaux: niveaux, test: c.test || null, version_app: c.version_app || APP_VERSION }); continue; }
    cartes.push({ id: c.id, type: c.type, cree: c.cree, ia: c.ia || null, brut_reduit: ['balayage'], faces: c.faces, fichiers: f, champs: c.champs, lecture: c.lecture ? { ...c.lecture, texte: undefined } : null, texte_lu: c.lecture ? c.lecture.texte : null, centrage: c.centrage, notes: c.notes, mesures: c.mesures || null, a_noter: c.a_noter || 'carte', signature: c.signature ? { ...c.signature, photos: c.signature.photos.map(x => ({ nom: x.nom, lampe: x.lampe, angle: x.angle })) } : null, capture: c.capture, incomplet: !!c.incomplet, diagnostic: c.diag || null, brut, brut_niveaux: niveaux, test: c.test || null, version_app: c.version_app || APP_VERSION });
  }
  fichiers.unshift({ nom: 'manifest.json', donnees: JSON.stringify({ format: 'capture-cartes', version: 4, version_app: APP_VERSION, exporte: new Date().toISOString(), cartes }, null, 1) });
  const quand0 = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const qui = ids && L.length === 1 ? ((L[0].champs && L[0].champs.joueur) || 'card').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) : '';
  const zip = await Zip.creer(fichiers), nom = qui ? `scan-${qui}-${quand0}.zip` : `lot-cartes-${quand0}.zip`;
  const file = new File([zip], nom, { type: 'application/zip' });
  let partage = false;
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: nom }); partage = true; } } catch (e) { if (e && e.name === 'AbortError') return false; }
  if (!partage) { const a = document.createElement('a'); a.href = URL.createObjectURL(zip); a.download = nom; document.body.appendChild(a); a.click(); a.remove(); }
  const quand = new Date().toISOString(); for (const c of L) { c.exporte = quand; await DB.put(c); } // cards stay on the phone
  renderListe(); return true;
}
$('#btnExportScan').onclick = () => exporter(false); $('#btnExport').onclick = () => exporter(false); $('#btnExportTout').onclick = () => exporter(true);

/* ---------- Camera ---------- */
async function ouvrirCamera() {
  $('#errCam').textContent = '';
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $('#errCam').textContent = 'This browser gives no camera access. Open the app in Safari, at its https address.'; return false; }
  try { flux = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } }); }
  catch (e) { $('#errCam').textContent = e && e.name === 'NotAllowedError' ? 'Camera access denied: allow it in Settings → Safari → Camera, then try again.' : 'Camera unavailable: ' + (e.message || e.name); return false; }
  piste = flux.getVideoTracks()[0];
  try { const cap = piste.getCapabilities ? piste.getCapabilities() : {}; lampeDispo = !!cap.torch; } catch (e) { lampeDispo = false; }
  try {
    const cap = piste.getCapabilities ? piste.getCapabilities() : {}, st = piste.getSettings ? piste.getSettings() : {};
    camInfo = { largeur: st.width || null, hauteur: st.height || null, largeur_max: cap.width && cap.width.max || null, hauteur_max: cap.height && cap.height.max || null,
      focus: cap.focusMode || null, torche: !!cap.torch, zoom_max: cap.zoom && cap.zoom.max || null, ips: st.frameRate || null, modele: null, plateforme: null };
    if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) navigator.userAgentData.getHighEntropyValues(['model', 'platformVersion']).then(h => { camInfo.modele = h.model || null; camInfo.plateforme = (h.platform || '') + ' ' + (h.platformVersion || ''); }).catch(() => {});
    else if (/iPhone|iPad/.test(navigator.userAgent)) camInfo.modele = /iPad/.test(navigator.userAgent) ? 'iPad' : 'iPhone (model not given by the browser)';
    try { localStorage.setItem('camInfo', JSON.stringify(camInfo)); } catch (e) {}
  } catch (e) { camInfo = null; }
  $('#btnLampe').hidden = !lampeDispo; lampe = false; majLampe();
  const v = $('#video'); v.srcObject = flux; await v.play().catch(() => {});
  return true;
}
async function regleLampe(on) { if (!lampeDispo) return; try { await piste.applyConstraints({ advanced: [{ torch: on }] }); lampe = on; } catch (e) { lampe = false; } majLampe(); }
function majLampe() { $('#btnLampe').textContent = lampe ? 'Light on' : 'Light'; $('#btnLampe').classList.toggle('on', !!lampe); }
$('#btnLampe').onclick = () => regleLampe(!lampe);
function fermerCamera() { clearInterval(boucle); boucle = null; if (flux) flux.getTracks().forEach(t => t.stop()); flux = null; piste = null; }

/* ---------- Scan flow: flat overview → 4 corners → 4 edges → circle with the lamp → flip ---------- */
function nouvelleFace(i) {
  Object.assign(S, { face: i, phase: 'cadre', cadreDebut: Date.now() + 1500, plats: 0, vues: {}, ticks: new Set(), hist: [], echecs: 0, coinIdx: 0, coinPlats: 0, coinPrev: null, coinVues: [], coinBloque: null,
    bordIdx: 0, bordPlats: 0, bordPrev: null, bordVues: [], bordBloque: null, rasIdx: 0, rasPlats: 0, rasVues: [], lampeCercle: false, echecsGardes: [],
    coinTampon: [], bordTampon: [], rasTampon: [], feuille: null, etui: null, fond: null, extras: [], balCote: 0, balIdx: 0, extIdx: 0 });
  $('#titre').textContent = `${TYPES[type].nom} · ${TYPES[type].libFaces[i]}`; $('#btnPhotoPro').hidden = true; $('#btnTerminer').disabled = true; $('#btnTerminer').textContent = 'Finish this side';
}
$('#btnScan').onclick = async () => {
  if (approfondi() && type === 'carte') await demanderOrientation(); // asked here: iPhone only allows it right after a tap
  if (window.App && App.liberer) App.liberer(); // the catalogue files take memory the camera images need
  if (!(await ouvrirCamera())) return;
  S = { exemplaire: App.aCertifier || null, categorie: type === 'carte' ? categorieAccueil() : '', faces: [], debut: Date.now(), idFiche: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), diag: { video: null, appareil: navigator.userAgent, lampe: lampeDispo, version_app: APP_VERSION, journal: [] },
    aNoter, sig: [], sigFait: aNoter === 'carte', guidesVus: new Set(),
    test: modeTest() ? { mode: 'all views', defauts_connus: (($('#connus') || {}).value || '').trim() } : null };
  nouvelleFace(0);
  if (aNoter === 'auto') debutSignature();
  document.querySelectorAll('.onglet').forEach(x => x.hidden = true); $('#fiche').hidden = true; $('#vue').hidden = false;
  clearInterval(boucle); boucle = setInterval(analyser, R.periode);
};
const journal = m => { if (S && S.diag) { S.diag.journal.push(`${((Date.now() - S.debut) / 1000).toFixed(1)} s · ${m}`); if (S.diag.journal.length > 200) S.diag.journal.shift(); } };
/* "Stop": keeps everything already captured. */
$('#btnFermer').onclick = () => { $('#guide').hidden = true; $('#btnPhotoPro').hidden = true;
  const aDeja = S && (S.faces.some(Boolean) || (S.vues && S.vues.centre));
  if (S && S.aNoter === 'auto' && S.sig && S.sig.length) { clearInterval(boucle); boucle = null; regleLampe(false); return enregistrerSignatureSeule(); }
  if (!aDeja) { fermerCamera(); S = null; $('#vue').hidden = true; App.onglet('scan'); renderListe(); return; }
  journal('stop requested');
  regleLampe(false);
  if (S.phase !== 'retourner' && S.vues.centre && !S.faces[S.face]) { stockerFace(); sauverBrouillon(); }
  $('#retourne').hidden = true; clearInterval(boucle); boucle = null; setTimeout(assemblerTout, 30);
};
$('#detail').onclick = () => $('#detail').classList.toggle('ouvert');
/* Player field: suggestions from the catalogues; a chosen card fills season, number, set and category */
setTimeout(() => { if (!window.App || !App.brancherSuggestions) return; App.brancherSuggestions($('#fJoueur'), {
  categorie: () => $('#fCat').value, numero: () => $('#fNumero').value, saison: () => $('#fSaison').value,
  change: () => { delete $('#form').dataset.ref; },
  remplir: r => { $('#fJoueur').value = r.joueur; $('#fNumero').value = r.numero; $('#fSaison').value = r.saison; $('#fSerie').value = r.serie;
    if (r.categorie && [...$('#fCat').options].some(o => o.value === r.categorie)) { $('#fCat').value = r.categorie; appliquerProfil(r.categorie); }
    $('#form').dataset.ref = r.id; $('#refInfo').textContent = 'Card found in the catalogue: fields filled in. Check the parallel and print run.'; } }); }, 0);
$('#btnTerminer').onclick = () => { if (S.phase === 'signature') return photoSignature(); if (S.phase === 'pro') return passerPro(); if (S.phase === 'balayage') return passerBalayage(); if (S.phase === 'lumext') return photoLumExt(); if (S.phase === 'coins') return passerCoin(); if (S.phase === 'bords') return passerBord(); if (S.phase === 'cercle') return finCercle(); if (S.phase === 'rasant') return passerRasant(); finFace(); };

/* Short step screen between stages: "analysing… / validated", no result shown (results come at the end). */
let pauseJusqua = 0;
function etape(titre, sousTitre) {
  const e = $('#etape'); e.querySelector('b').textContent = titre; e.querySelector('span').textContent = sousTitre || '';
  e.hidden = false; e.classList.remove('fait'); void e.offsetWidth; e.classList.add('anim');
  pauseJusqua = Date.now() + 1300;
  setTimeout(() => e.classList.add('fait'), 650);
  setTimeout(() => { e.hidden = true; e.classList.remove('anim', 'fait'); }, 1300);
}

/* ---------- Measures on one frame ---------- */
const petit = document.createElement('canvas');
function nettete(c, q) {
  const xs = q.map(p => p[0]), ys = q.map(p => p[1]), w0 = Math.max(...xs) - Math.min(...xs), h0 = Math.max(...ys) - Math.min(...ys);
  const x0 = Math.max(1, Math.round(Math.min(...xs) + w0 * 0.15)), x1 = Math.min(c.width - 2, Math.round(Math.max(...xs) - w0 * 0.15));
  const y0 = Math.max(1, Math.round(Math.min(...ys) + h0 * 0.15)), y1 = Math.min(c.height - 2, Math.round(Math.max(...ys) - h0 * 0.15));
  if (x1 - x0 < 10 || y1 - y0 < 10) return 0;
  const w = x1 - x0, h = y1 - y0, d = c.getContext('2d').getImageData(x0, y0, w, h).data, g = new Float32Array(w * h);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  let s = 0, s2 = 0, n = 0;
  for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) { const i = y * w + x, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]; s += l; s2 += l * l; n++; }
  return s2 / n - (s / n) ** 2;
}
function reflets(c, q) {
  const xs = q.map(p => p[0]), ys = q.map(p => p[1]), x0 = Math.max(0, Math.round(Math.min(...xs))), y0 = Math.max(0, Math.round(Math.min(...ys)));
  const w = Math.min(c.width - x0, Math.round(Math.max(...xs) - x0)), h = Math.min(c.height - y0, Math.round(Math.max(...ys) - y0));
  if (w < 10 || h < 10) return 0;
  const d = c.getContext('2d').getImageData(x0, y0, w, h).data; let n = 0, t = 0;
  for (let i = 0; i < d.length; i += 16) { t++; if (d[i] > 248 && d[i + 1] > 248 && d[i + 2] > 248) n++; }
  return n / t;
}
/* Direction from which the phone looks at the card, in screen coordinates: the closer edge looks longer. */
function direction(q) {
  const L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const hg = L(q[0], q[3]), hd = L(q[1], q[2]), lh = L(q[0], q[1]), lb = L(q[3], q[2]);
  const dx = -(hg - hd) / (hg + hd), dy = -(lh - lb) / (lh + lb);
  return { dx, dy, m: Math.hypot(dx, dy), a: Math.atan2(dy, dx) };
}
function empreinte(c, q) { // small straightened image, to recognise the flip
  const r = Etat.redresser(c, q, false, { largeur: 32, hauteur: 45, source: c }), d = r.getContext('2d').getImageData(0, 0, 32, 45).data, g = [];
  for (let i = 0; i < d.length; i += 4) g.push((d[i] + d[i + 1] + d[i + 2]) / 3); return g;
}
const ecart = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
function copieVideo(maxCote) {
  const v = $('#video'), k = maxCote ? Math.min(1, maxCote / Math.max(v.videoWidth, v.videoHeight)) : 1, c = document.createElement('canvas');
  c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); return c;
}

/* ---------- Viewfinder: target frame (ideal card size), tilted during the circle ---------- */
function cadreCible(r) {
  const ratio = TYPES[type].ratio, h = Math.min(r.height * 0.68, r.width * 0.72 / ratio), w = h * ratio; // card ≈ 72 % of the width: about 18–22 cm away
  return { cx: r.width / 2, cy: r.height / 2, w, h };
}
function cadreIncline(g, a, th) {
  const D = 1.7 * g.h, d = [Math.cos(a), Math.sin(a)];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
    const p = [u * g.w / 2, v * g.h / 2], s = p[0] * d[0] + p[1] * d[1];
    const pp = [p[0] - d[0] * s * (1 - Math.cos(th)), p[1] - d[1] * s * (1 - Math.cos(th))], z = -s * Math.sin(th), k = D / (D + z);
    return [g.cx + pp[0] * k, g.cy + pp[1] * k];
  });
}
function projection() {
  const cv = $('#overlay'), v = $('#video'), r = cv.getBoundingClientRect();
  const s = Math.max(r.width / v.videoWidth, r.height / v.videoHeight), ox = (r.width - v.videoWidth * s) / 2, oy = (r.height - v.videoHeight * s) / 2, kk = petit.width / v.videoWidth;
  return { r, s: s / kk, P: ([px, py]) => [ox + px / kk * s, oy + py / kk * s], Q: ([sx, sy]) => [(sx - ox) / s * kk, (sy - oy) / s * kk] };
}
function placement(q) {
  const { r, P } = projection(), g = cadreCible(r), pts = q.map(P), L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const haut = (L(pts[0], pts[3]) + L(pts[1], pts[2])) / 2, larg = (L(pts[0], pts[1]) + L(pts[3], pts[2])) / 2;
  const cx = pts.reduce((a, p) => a + p[0], 0) / 4, cy = pts.reduce((a, p) => a + p[1], 0) / 4;
  return { taille: Math.max(haut, larg) / g.h, decal: Math.hypot(cx - g.cx, cy - g.cy) / g.h };
}
function attendu() {
  const { r, s, Q } = projection(), g = cadreCible(r), c = Q([g.cx, g.cy]);
  return { cx: c[0], cy: c[1], h: g.h / s };
}
const cibleCoin = (r, i) => [r.width * [0.3, 0.7, 0.7, 0.3][i], r.height * [0.33, 0.33, 0.67, 0.67][i]];
const cibleBord = (r, k) => [r.width * [0.5, 0.7, 0.5, 0.3][k], r.height * [0.33, 0.5, 0.67, 0.5][k]];

/* ---------- Step instructions: a sketch before each step (guides.js). The analysis waits until "Got it". ---------- */
function montrerGuide(phase) {
  const g = GUIDES[phase], z = $('#guide'); S.guideOuvert = phase;
  const nb = Guides.ORDRE.filter(k => S.guidesVus.has(S.face + ':' + k)).length + 1;
  z.querySelector('.gNum').textContent = `Step ${nb} · ${g.niveau}${S.face ? ' · back' : ''}`;
  z.querySelector('.gCroquis').innerHTML = g.croquis; $('#guideTitre').textContent = g.titre;
  z.querySelector('.gTexte').textContent = g.texte; z.querySelector('.gPoints').innerHTML = g.points.map(p => `<li>${p}</li>`).join('');
  z.hidden = false; $('#guideOk').focus();
}
function fermerGuide(plus) {
  $('#guide').hidden = true; if (!S || !S.guideOuvert) return;
  const ph = S.guideOuvert, t = Date.now(); S.guidesVus.add(S.face + ':' + ph); S.guideOuvert = null; pauseJusqua = t + 700;
  if (plus) { try { localStorage.setItem('guides', '0'); } catch (e) {} $('#guides').checked = false; }
  // the step's own timers start now, not while the instructions were open
  if (ph === 'coins') { S.coinDebut = t; if (S.coinBloque) S.coinBloque.depuis = t; }
  if (ph === 'bords' && S.bordBloque) S.bordBloque.depuis = t;
  if (ph === 'pro') S.proPause = t + 3000;
  if (ph === 'balayage') S.balPause = t + 2500;
  journal(`instructions read: ${ph}`);
}
if (location.hostname === 'localhost') window.__test = { S: () => S, niveauVue, phase: ph => { S.phase = ph; }, pro: () => debutPro(), bal: () => { debutBalayage(); S.balCote = 3; } }; // local tests only
$('#guideOk').onclick = () => fermerGuide(false);
$('#guideStop').onclick = () => fermerGuide(true);


/* ---------- Back: return to the previous step and take its photos again ----------
   The scan state is saved at the start of every step (copies of its lists); Back puts the previous one back,
   so the photos taken since are dropped. Live parts (journal, instructions already read) are kept. */
const GARDER = new Set(['diag', 'guidesVus', 'guideOuvert', 'travers', 'pile', 'etapeCour']);
const etapeCle = () => S ? [S.face, S.phase, S.coinIdx, S.bordIdx, S.rasIdx, S.balCote, S.extIdx, S.proIdx, S.sigIdx].join('|') : '';
function copieEtat(o) {
  const n = {};
  for (const [k, v] of Object.entries(o)) { if (GARDER.has(k)) continue;
    n[k] = Array.isArray(v) ? v.slice() : v instanceof Set ? new Set(v) : v instanceof Map ? new Map(v) : v && Object.getPrototypeOf(v) === Object.prototype ? { ...v } : v; }
  return n;
}
function noterEtape() {
  if (S.phase === 'retourner') return; // the flip screen is not a step of its own
  (S.pile = S.pile || []).push(copieEtat(S)); if (S.pile.length > 60) S.pile.shift();
  $('#btnPrec').disabled = S.pile.length < 2;
}
function etapePrecedente() {
  if (!S || !S.pile || S.pile.length < 2 || S.extraOccupe || enCours) return;
  S.pile.pop(); const prec = copieEtat(S.pile[S.pile.length - 1]);
  for (const k of Object.keys(S)) if (!GARDER.has(k) && !(k in prec)) delete S[k];
  Object.assign(S, prec); S.etapeCour = etapeCle(); S.guidesVus.delete(S.face + ':' + S.phase);
  journal(`back to ${S.phase} (side ${S.face + 1})`);
  $('#retourne').hidden = true; remettreBoutons(); pauseJusqua = Date.now() + 1500; $('#btnPrec').disabled = S.pile.length < 2;
}
function remettreBoutons() {
  const ph = S.phase, t = $('#btnTerminer'), lab = { cadre: 'Finish this side', coins: 'Skip this corner', bords: 'Skip this edge', cercle: 'Finish this side', rasant: 'Skip this view', balayage: 'Skip this side', lumext: 'Take photo', pro: 'Skip', signature: 'Take photo' };
  t.textContent = lab[ph] || 'Finish this side'; t.disabled = ph === 'cadre' || (ph === 'cercle' && S.ticks.size < R.minTicks);
  $('#btnPhotoPro').hidden = ph !== 'pro';
  $('#titre').textContent = ph === 'signature' ? 'Autograph' : `${TYPES[type].nom} · ${TYPES[type].libFaces[S.face]}`;
  regleLampe(['cercle', 'rasant', 'balayage'].includes(ph) || (ph === 'signature' && (etapesSig()[S.sigIdx] || {}).lampe));
}
$('#btnPrec').onclick = () => etapePrecedente();

/* ---------- Analysis loop ---------- */
/* iPhone cannot lock portrait in a web app: when the screen turns sideways (phone tilted too far), the camera image turns too.
   The analysis waits until the phone is upright again, so no sideways frame is kept. */
const deTravers = () => innerWidth > innerHeight;
function analyser() {
  const tr = deTravers(); $('#paysage').hidden = !tr;
  if (tr) { if (S && !S.travers) { S.travers = true; journal('screen turned sideways: paused'); } return; }
  if (S && S.travers) { S.travers = false; journal('upright again'); pauseJusqua = Date.now() + 600; }
  if (enCours || !S || Date.now() < pauseJusqua || S.guideOuvert) return;
  { const k = etapeCle(); if (k !== S.etapeCour) { S.etapeCour = k; noterEtape(); } }
  if (S.guidesVus && guidesActifs() && GUIDES[S.phase] && !S.guidesVus.has(S.face + ':' + S.phase)) return montrerGuide(S.phase);
  enCours = true;
  try {
    const v = $('#video'); if (!v.videoWidth) return;
    if (!S.diag.video) S.diag.video = `${v.videoWidth}x${v.videoHeight}`;
    const k = Math.min(1, R.taille / Math.max(v.videoWidth, v.videoHeight));
    petit.width = Math.round(v.videoWidth * k); petit.height = Math.round(v.videoHeight * k);
    petit.getContext('2d', { willReadFrequently: true }).drawImage(v, 0, 0, petit.width, petit.height);
    const E = { q: null, ok: false, msg: '', detail: '' };
    if (S.phase === 'pro') { analyserPro(E); S.dernier = E; dessiner(E); return; }
    if (S.phase === 'signature') { analyserSignature(E); S.dernier = E; dessiner(E); return; }
    if (S.phase === 'balayage' || S.phase === 'lumext') { analyserExtra(E); S.dernier = E; dessiner(E); return; }
    if (S.phase === 'coins') { analyserCoin(E, k); S.dernier = E; dessiner(E); return; }
    if (S.phase === 'bords') { analyserBord(E, k); S.dernier = E; dessiner(E); return; }
    const det = Etat.detecter(petit, { ratio: TYPES[type].ratio, tolerance: 0.035, taille: R.taille, attendu: attendu() });
    if (S.phase === 'retourner') { retournement(det); dessiner(E); return; }
    if (!det.formatOk || det.confiance < 0.45) {
      S.echecs++; S.plats = 0;
      if (diagActif() && [25, 75, 150].includes(S.echecs) && S.echecsGardes.length < 3) { S.echecsGardes.push({ phase: S.phase, canvas: copieVideo(1600), raison: det.raison || '' }); journal(`detection failed (${S.phase}): ${det.raison || ''}`); }
      E.msg = S.echecs > 25 ? 'I can\'t find the card edges' : 'Place the card in the frame';
      E.detail = S.echecs > 25 ? 'Whole card inside the white frame, on a plain background, nothing around it.' : 'The whole card visible, with a little background around it.';
    } else {
      S.echecs = 0; E.q = det.quad;
      S.hist.push(det.quad); if (S.hist.length > 3) S.hist.shift();
      const diag = Math.hypot(petit.width, petit.height), prev = S.hist[S.hist.length - 2];
      const bouge = prev ? Math.max(...det.quad.map((p, i) => Math.hypot(p[0] - prev[i][0], p[1] - prev[i][1]))) / diag : 1;
      const net = nettete(petit, det.quad), refl = reflets(petit, det.quad), dir = direction(det.quad);
      Object.assign(E, { dir, refl });
      const cercle = S.phase === 'cercle' || S.phase === 'rasant', ras = S.phase === 'rasant', pl = placement(det.quad);
      E.place = pl;
      if (det.touche || pl.taille > (ras ? 1.45 : cercle ? 1.25 : 1.12)) { E.msg = 'Move back a little'; E.detail = 'The card must fit inside the white frame.'; S.plats = 0; }
      else if (pl.taille < (ras ? 0.6 : cercle ? 0.72 : 0.82)) { E.msg = 'Move closer'; E.detail = 'Let the card fill the white frame.'; S.plats = 0; }
      else if (pl.decal > (ras ? 0.34 : cercle ? 0.24 : 0.12)) { E.msg = 'Centre the card in the frame'; E.detail = 'Move the phone without tilting it.'; S.plats = 0; }
      else if (bouge > (cercle ? R.stabCercle : R.stab)) { E.msg = cercle && !ras ? 'Slower' : 'Hold still'; E.detail = cercle && !ras ? 'Take 5 to 10 seconds for the full circle.' : 'Keep the phone still for a moment.'; S.plats = 0; S.rasPlats = 0; if (ras) vider(S.rasTampon); }
      else if (net < R.netMin) { E.msg = 'Focusing…'; E.detail = 'If the image stays blurry, move the phone back a little.'; }
      else if (S.phase === 'cadre') {
        if (dir.m > R.plat) { E.msg = 'Hold the phone flat'; E.detail = 'Right above the card, parallel to it.'; S.plats = 0; }
        else if (bouge > R.stabPlat) { E.msg = 'Hold still'; E.detail = 'The photo of the side is taken when the phone stops moving.'; S.plats = Math.max(0, S.plats - 2); }
        else { E.ok = true; S.plats++; E.msg = 'Perfect, hold still'; E.detail = '';
          garder(S.vues, 'centre', det.quad, net, refl, k);
          const nc = S.vues.centre ? S.vues.centre.net : 0, ref = S.netRecto, assez = !ref || S.face === 0 || nc >= 0.7 * ref || Date.now() - (S.cadreDebut || 0) > 8000;
          if (S.plats >= R.platRequis && !assez) { E.ok = false; E.msg = 'Hold still, sharpening'; E.detail = 'This side needs a sharper picture (it is used for the 3D view). More light helps.'; }
          if (S.plats >= R.platRequis && assez) finCadre(det.quad); }
      } else if (ras) {
        // tilt estimated from the perspective of the card (frame at the usual distance)
        const tilt = Math.asin(Math.min(1, Math.hypot(dir.dx / 0.21, dir.dy / 0.29))) * 180 / Math.PI, cible = RAS_DIRS[S.rasIdx];
        let da = Math.abs(((dir.a - cible) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
        E.tilt = tilt;
        if (tilt < R.rasMin || tilt > R.rasMax || da > 0.55) vider(S.rasTampon);
        if (tilt < R.rasMin) { E.msg = `Tilt much more, toward the ${NOMS_RAS[S.rasIdx]}`; E.detail = 'Like the frame: about 30°. The light then skims the card and shows creases and dents.'; S.rasPlats = 0; }
        else if (tilt > R.rasMax) { E.msg = 'A little less tilt'; E.detail = 'About 30° is right.'; S.rasPlats = 0; }
        else if (da > 0.55) { E.msg = `Tilt toward the ${NOMS_RAS[S.rasIdx]}`; E.detail = 'Follow the frame.'; S.rasPlats = 0; }
        else { E.ok = true; S.rasPlats++; E.msg = 'Perfect, hold still'; E.detail = '';
          const z = garderRas(det.quad, net, refl, k, tilt);
          if (S.rasPlats >= R.rasPlats) { S.rasVues[S.rasIdx] = fusionnerTampon(S.rasTampon, z); journal(`low-angle view ${S.rasIdx} taken (${Math.round(tilt)}°, ${z.fusion} frames merged)`); suivantRasant(); } }
      } else {
        E.ok = true;
        const t = ((Math.round(((dir.a + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * R.ticks)) % R.ticks);
        if (dir.m >= R.tickMin && dir.m <= R.tickMax) {
          S.ticks.add(t);
          garder(S.vues, 's' + Math.floor(t / (R.ticks / R.secteurs)), det.quad, net, refl, k);
        }
        const reste = R.finTicks - S.ticks.size;
        if (dir.m > R.tickMax) { E.msg = 'A little less tilt'; E.detail = 'A few degrees are enough.'; }
        else { E.msg = reste <= 3 && reste > 0 ? `Almost there: ${reste} more` : 'Tilt like the frame, turning around'; E.detail = `${S.ticks.size} / ${R.finTicks}${S.lampeCercle ? ' · the light reveals scratches, holo and parallels' : ' · follow the arrow'}`; }
        $('#btnTerminer').disabled = S.ticks.size < R.minTicks;
        if (S.ticks.size >= R.finTicks) finCercle();
      }
    }
    S.dernier = E; dessiner(E);
  } catch (e) { console.error(e); journal('error: ' + (e.message || e)); } finally { enCours = false; }
}
function garder(vues, cle, q, net, refl, k) {
  const score = net * (1 - Math.min(0.9, refl * 20)), ex = vues[cle];
  if (ex && ex.score >= score) return;
  // limited memory on iPhone: only the overview is kept at full resolution
  const v = $('#video'), c = ex ? ex.canvas : document.createElement('canvas'), r = cle === 'centre' ? 1 : Math.min(1, 1800 / Math.max(v.videoWidth, v.videoHeight));
  c.width = Math.round(v.videoWidth * r); c.height = Math.round(v.videoHeight * r); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  vues[cle] = { canvas: c, quad: q.map(([x, y]) => [x / k * r, y / k * r]), score, refl, net, lampe: lampe };
}

/* Frames kept while the view is steady: they are aligned and averaged when the step is validated (less noise). */
function vider(t) { if (!t) return; for (const z of t.splice(0)) if (z && z.canvas) z.canvas.width = z.canvas.height = 0; }
function pousser(t, z, n) { t.push(z); while (t.length > n) { const o = t.shift(); o.canvas.width = o.canvas.height = 0; } }
/* the current frame (whose lines are known) as reference, earlier ones aligned on it */
function fusionnerTampon(t, ref) {
  const autres = t.filter(z => z !== ref), f = Mesure.fusionner([ref.canvas, ...autres.map(z => z.canvas)]);
  if (f.canvas && f.canvas !== ref.canvas) { ref.canvas.width = ref.canvas.height = 0; ref.canvas = f.canvas; }
  for (const z of autres) z.canvas.width = z.canvas.height = 0; t.length = 0;
  ref.fusion = f.n; return ref;
}

/* ---------- Corners close up ---------- */
function finCadre(q) {
  S.empreinteFace = empreinte(petit, q);
  if (S.face === 0 && S.vues.centre) S.netRecto = S.vues.centre.net;
  journal(`overview taken (${TYPES[type].faces[S.face]})`);
  let sousTitre = 'Overview captured';
  if (type === 'carte') {
    const c = S.vues.centre;
    try { S.feuille = Mesure.feuille(c.canvas, c.quad); } catch (e) { console.error(e); S.feuille = { ok: false, raison: 'error' }; }
    try { S.etui = Mesure.etui(c.canvas, c.quad, S.feuille && S.feuille.ok ? S.feuille : null); } catch (e) { console.error(e); S.etui = null; }
    try { S.fond = Mesure.contrasteFond(c.canvas, c.quad); } catch (e) { console.error(e); S.fond = null; }
    const fondFaible = S.fond && S.fond.faibles.length >= 3;
    if (S.fond) journal(`background contrast: min ${S.fond.min}, median ${S.fond.med}, ${S.fond.faibles.length} weak places`);
    journal(`reference sheet: ${S.feuille.ok ? (S.feuille.largeur ? `${S.feuille.largeur} x ${S.feuille.hauteur} mm` : 'found, card edges not measured') : S.feuille.raison}` + (S.etui && S.etui.detecte ? ' · sleeve suspected' : ''));
    if (S.feuille.ok) sousTitre = S.feuille.largeur ? `Reference sheet found · ${S.feuille.largeur.toFixed(1)} × ${S.feuille.hauteur.toFixed(1)} mm` : 'Reference sheet found';
    S.phase = 'coins'; S.coinIdx = 0; S.coinDebut = Date.now(); $('#btnTerminer').disabled = false; $('#btnTerminer').textContent = 'Skip this corner';
    if (fondFaible) return controle('Background too close to the card', `Around the ${[...new Set(S.fond.faibles.map(f => f.cote))].join(', ')} edge the background has nearly the same colour as the card border: corners and edges cannot be measured there. Put the card on the reference sheet or on a plain cloth of a clearly different colour (dark for light borders, light for dark borders), then scan this side again.`, 'Scan this side again', () => { journal('background: side restarted'); nouvelleFace(S.face); }, 'Continue anyway', () => { journal('background: user continued'); S.fond.ignore = true; etape('Centering', sousTitre); });
    if (S.etui && S.etui.detecte) return controle('Sleeve or toploader?', 'A plastic edge seems to surround the card. Through plastic, corners, edges and surface cannot be graded reliably. Take the card out and scan this side again.', 'Scan this side again', () => { journal('sleeve: side restarted'); nouvelleFace(S.face); }, 'The card is not in a sleeve', () => { journal('sleeve: user says no'); S.etui.ignore = true; etape('Centering', sousTitre); });
    etape('Centering', sousTitre);
  }
  else { debutCercle(); etape('Overview captured', 'Next: surface'); }
}
/* Quality gate: stops the scan and asks to redo a step (or go on, the user decides). */
function controle(titre, texte, lib1, f1, lib2, f2) {
  const g = $('#controle'); g.querySelector('b').textContent = titre; g.querySelector('p').textContent = texte;
  const [b1, b2] = g.querySelectorAll('button'); b1.textContent = lib1; b2.textContent = lib2;
  pauseJusqua = Infinity; g.hidden = false;
  const fin = f => () => { g.hidden = true; pauseJusqua = 0; b1.onclick = b2.onclick = null; f(); };
  b1.onclick = fin(f1); b2.onclick = fin(f2);
}
/* After a capture, the same frame must not validate the next target: the phone has to move first. */
function debloque(bloque, pt, m) {
  if (!bloque) return true;
  if (Date.now() - bloque.depuis < 700) return false;
  if (!pt) { bloque.perdu = (bloque.perdu || 0) + 1; return false; }
  if (bloque.perdu >= 2 || Math.hypot(pt[0] - bloque.pt[0], pt[1] - bloque.pt[1]) / m > 0.25) return true;
  return false;
}
function analyserCoin(E, k) {
  const i = S.coinIdx, { r, Q } = projection(), cible = Q(cibleCoin(r, i)), m = Math.min(petit.width, petit.height);
  const c = Etat.coin(petit, i, { cible, taille: R.taille });
  E.coin = c; E.msg = `Corner ${NOMS_COINS[i]}`;
  E.detail = 'Bring the phone close (about 10 cm) and set the card corner in the bracket.';
  const presque = c.pt && c.ecart < 0.1 && c.note > 0.25; // corner found but a low-contrast edge (card thickness, shadow)
  if (S.coinBloque && !debloque(S.coinBloque, (c.ok || presque) ? c.pt : null, m)) { E.msg = `Now the ${NOMS_COINS[i]} corner`; E.detail = 'Move the phone to the corner shown in the small sketch.'; return; }
  S.coinBloque = null;
  if (!c.ok && !presque) { S.coinPlats = 0; S.coinPrev = null; vider(S.coinTampon); return; }
  const bouge = S.coinPrev ? Math.hypot(c.pt[0] - S.coinPrev[0], c.pt[1] - S.coinPrev[1]) / m : 1; S.coinPrev = c.pt;
  const a = m * 0.2, p = c.pt, zone = [p, [p[0] + SX[i] * a, p[1]], [p[0] + SX[i] * a, p[1] + SY[i] * a], [p[0], p[1] + SY[i] * a]];
  const net = nettete(petit, zone);
  if (bouge > R.stab * 1.5) { E.msg = 'Hold still'; E.detail = 'Corner found: keep the phone still.'; S.coinPlats = 0; vider(S.coinTampon); return; }
  if (net < R.netMin) { E.msg = 'Focusing…'; E.detail = 'If the image stays blurry, move the phone back a little.'; return; }
  E.ok = true; S.coinPlats += c.ok ? 1 : 0.25; E.msg = 'Perfect, hold still'; E.detail = '';
  const z = decoupe([p[0] / k, p[1] / k], 'coin', i); pousser(S.coinTampon, z, R.coinPlats);
  if (S.coinPlats >= R.coinPlats) {
    S.coinVues[i] = fusionnerTampon(S.coinTampon, z); Object.assign(S.coinVues[i], { v: shiftV({ a: c.v.a, b: c.v.b / k }, S.coinVues[i]), h: shiftH({ a: c.h.a, b: c.h.b / k }, S.coinVues[i]), net, note: c.note });
    journal(`corner ${i} taken (sharpness ${Math.round(net)}, ${z.fusion} frames merged)`);
    S.coinBloque = { pt: c.pt, depuis: Date.now() };
    suivantCoin();
  }
}
/* Keeps only the area around the corner or edge (full resolution). */
function decoupe(pt, quoi, i) {
  const v = $('#video'), m = Math.min(v.videoWidth, v.videoHeight);
  let x0, y0, x1, y1;
  if (quoi === 'coin') { const ext = m * 0.12, int = m * 0.62; x0 = SX[i] > 0 ? pt[0] - ext : pt[0] - int; x1 = SX[i] > 0 ? pt[0] + int : pt[0] + ext; y0 = SY[i] > 0 ? pt[1] - ext : pt[1] - int; y1 = SY[i] > 0 ? pt[1] + int : pt[1] + ext; }
  else { const horiz = i === 0 || i === 2, demi = m * 0.62, ep = m * 0.22; x0 = horiz ? pt[0] - demi : pt[0] - ep; x1 = horiz ? pt[0] + demi : pt[0] + ep; y0 = horiz ? pt[1] - ep : pt[1] - demi; y1 = horiz ? pt[1] + ep : pt[1] + demi; }
  x0 = Math.max(0, Math.round(x0)); y0 = Math.max(0, Math.round(y0)); x1 = Math.min(v.videoWidth, Math.round(x1)); y1 = Math.min(v.videoHeight, Math.round(y1));
  const c = document.createElement('canvas'); c.width = x1 - x0; c.height = y1 - y0; c.getContext('2d').drawImage(v, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
  return { canvas: c, pt: [pt[0] - x0, pt[1] - y0], x0, y0 };
}
const shiftV = (l, z) => ({ a: l.a, b: l.b + l.a * z.y0 - z.x0 }); // x = a·y + b, into crop coordinates
const shiftH = (l, z) => ({ a: l.a, b: l.b + l.a * z.x0 - z.y0 }); // y = a·x + b
function suivantCoin() {
  S.coinIdx++; S.coinPlats = 0; S.coinPrev = null; S.coinDebut = Date.now();
  if (S.coinIdx >= 4) debutBords();
}
function passerCoin() { journal(`corner ${S.coinIdx} skipped`); S.coinBloque = null; vider(S.coinTampon); suivantCoin(); }

/* ---------- Edges close up (middle of each side) ---------- */
function debutBords() {
  S.phase = 'bords'; S.bordIdx = 0; S.bordPlats = 0; S.bordPrev = null; S.bordBloque = { pt: null, depuis: Date.now(), perdu: 2 };
  $('#btnTerminer').textContent = 'Skip this edge'; $('#btnTerminer').disabled = false;
  etape('Corners', 'Captured · analysing');
}
function analyserBord(E, k) {
  const j = S.bordIdx, { r, Q } = projection(), cible = Q(cibleBord(r, j)), m = Math.min(petit.width, petit.height);
  E.msg = `Edge: ${NOMS_BORDS[j]}`; E.detail = 'Bring the phone close (about 10 cm) and lay the middle of this edge on the white line.';
  const G = Etat._gris(petit, R.taille); G.fond = true; G.fars = [0.09, 0.15];
  const cote = ['t', 'r', 'b', 'l'][j], L = Etat._bord(G, cote);
  let ok = false, pt = null, ligne = null;
  if (L && L.part >= 0.5) {
    const horiz = j === 0 || j === 2, kk = G.k;
    // position of the line at the target, in small-frame coordinates
    if (horiz) { const x = cible[0], y = (L.a * x * kk + L.b) / kk; pt = [x, y]; ligne = { a: L.a, b: L.b / kk }; }
    else { const y = cible[1], x = (L.a * y * kk + L.b) / kk; pt = [x, y]; ligne = { a: L.a, b: L.b / kk }; }
    ok = Math.abs(horiz ? pt[1] - cible[1] : pt[0] - cible[0]) / m < 0.12 && Math.abs(L.a) < 0.2;
  }
  E.bord = { ok, pt, ligne, j };
  if (S.bordBloque && !debloque(S.bordBloque, ok ? pt : null, m)) { E.msg = `Now the ${NOMS_BORDS[j]} edge`; E.detail = 'Move the phone to the edge shown in the small sketch.'; return; }
  S.bordBloque = null;
  if (!ok) { S.bordPlats = 0; S.bordPrev = null; vider(S.bordTampon); return; }
  const bouge = S.bordPrev ? Math.hypot(pt[0] - S.bordPrev[0], pt[1] - S.bordPrev[1]) / m : 1; S.bordPrev = pt;
  const a = m * 0.15, dn = [[0, 1], [-1, 0], [0, -1], [1, 0]][j], c0 = [pt[0] + dn[0] * a, pt[1] + dn[1] * a]; // sharpness measured on the card side of the edge
  const zone = [[c0[0] - a, c0[1] - a], [c0[0] + a, c0[1] - a], [c0[0] + a, c0[1] + a], [c0[0] - a, c0[1] + a]], net = nettete(petit, zone);
  if (bouge > R.stab * 1.5) { E.msg = 'Hold still'; E.detail = 'Edge found: keep the phone still.'; S.bordPlats = 0; vider(S.bordTampon); return; }
  if (net < R.netMin) { E.msg = 'Focusing…'; E.detail = 'If the image stays blurry, move the phone back a little.'; return; }
  E.ok = true; S.bordPlats++; E.msg = 'Perfect, hold still'; E.detail = '';
  const z = decoupe([pt[0] / k, pt[1] / k], 'bord', j); pousser(S.bordTampon, z, R.bordPlats);
  if (S.bordPlats >= R.bordPlats) {
    const horiz = j === 0 || j === 2;
    fusionnerTampon(S.bordTampon, z);
    z.line = horiz ? shiftH({ a: ligne.a, b: ligne.b / k }, z) : shiftV({ a: ligne.a, b: ligne.b / k }, z);
    S.bordVues[j] = z; S.bordVues[j].net = net;
    journal(`edge ${j} taken (sharpness ${Math.round(net)}, ${z.fusion} frames merged)`);
    S.bordBloque = { pt, depuis: Date.now() };
    suivantBord();
  }
}
function suivantBord() { S.bordIdx++; S.bordPlats = 0; S.bordPrev = null; if (S.bordIdx >= 4) { debutCercle(); etape('Edges', 'Captured · analysing'); } }
function passerBord() { journal(`edge ${S.bordIdx} skipped`); S.bordBloque = null; vider(S.bordTampon); suivantBord(); }
function debutCercle() {
  S.phase = 'cercle'; S.ticks = new Set(); S.hist = [];
  if (lampeDispo && type === 'carte') { regleLampe(true); S.lampeCercle = true; }
  $('#btnTerminer').textContent = 'Finish this side'; $('#btnTerminer').disabled = true;
}

/* ---------- Low-angle light: phone tilted about 30° toward each side, light on ---------- */
function finCercle() {
  if (type !== 'carte' || !(lampeDispo || window.__forcerRasant)) return type === 'carte' && proActif() ? debutPro() : finFace();
  S.phase = 'rasant'; S.rasIdx = 0; S.rasPlats = 0; S.hist = [];
  $('#btnTerminer').textContent = 'Skip this view'; $('#btnTerminer').disabled = false;
  etape('Surface', 'Captured · now low-angle light');
}
function garderRas(q, net, refl, k, tilt) {
  const v = $('#video'), r = Math.min(1, 1800 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas');
  c.width = Math.round(v.videoWidth * r); c.height = Math.round(v.videoHeight * r); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  const z = { canvas: c, quad: q.map(([x, y]) => [x / k * r, y / k * r]), net, refl, tilt: Math.round(tilt), dir: NOMS_RAS[S.rasIdx] };
  pousser(S.rasTampon, z, R.rasPlats); return z;
}
function suivantRasant() { S.rasIdx++; S.rasPlats = 0; S.hist = []; vider(S.rasTampon); if (S.rasIdx >= 4) { if (approfondi()) debutBalayage(); else if (proActif()) debutPro(); else finFace(); } }
function passerRasant() { journal(`low-angle view ${S.rasIdx} skipped`); suivantRasant(); }

/* ---------- Pro scan (test): phone held still on a stand, an LED lamp moved around the card (8 directions), then UV.
   The phone does not move, so all the photos line up by themselves: the relief map (like TAG's) is computed from them.
   A photo is taken by itself when the picture has changed (lamp moved) and then stays still for a moment. ---------- */
const PRO_ETAPES = [{ cle: 'ambiant', titre: 'Phone light off, no lamp', aide: 'Put the phone on a stand or on a pile of books, above the card, card fully in the picture. Turn the room light down if you can. The first photo is taken by itself when everything is still.' },
  ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => ({ cle: 'led-' + (i + 1), led: i, titre: `LED lamp at position ${i + 1} of 8`, aide: 'Lamp resting on the table, 20–30 cm from the card, at the place shown in orange. Tilt it down just enough for the light to skim the card (10–20°). Hold it still: the photo is taken by itself.' })),
  { cle: 'uv', uv: true, titre: 'UV lamp, one photo from above', aide: 'Room as dark as possible, LED lamp off. Shine the UV lamp on the whole card from above (20–30 cm) and hold still: one photo is enough, UV shows repairs, glue and cleaning from any direction. No UV lamp: tap Skip.' }];
function vignette() { const c = copieVideo(48), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, v = new Float32Array(d.length / 4); for (let i = 0; i < v.length; i++) v[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3; c.width = c.height = 0; return v; }
const ecartV = (a, b) => { if (!a || !b || a.length !== b.length) return 999; let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
function debutPro() {
  S.phase = 'pro'; S.proIdx = 0; S.proRef = null; S.proPrec = null; S.proStable = 0; S.extraOccupe = false; S.proPause = Date.now() + 5000;
  regleLampe(false); $('#btnTerminer').textContent = 'Skip'; $('#btnTerminer').disabled = false; $('#btnPhotoPro').hidden = false;
  etape('Pro scan', 'Phone on a stand · LED lamp · UV');
}
async function photoPro() {
  const et = PRO_ETAPES[S.proIdx]; if (!et || S.extraOccupe) return; S.extraOccupe = true;
  try { await prendreExtra(`pro-${et.cle}`, { etape: et.cle, manuel: true }); S.proRef = vignette(); S.proIdx++; S.proStable = 0; S.proPause = Date.now() + 1200; journal(`pro view ${et.cle} taken by hand`);
    if (S.proIdx >= PRO_ETAPES.length) { $('#btnPhotoPro').hidden = true; finFace(); } }
  catch (e) { journal('pro view: ' + (e.message || e)); } finally { S.extraOccupe = false; }
}
$('#btnPhotoPro').onclick = () => photoPro();
function passerPro() { journal(`pro step ${PRO_ETAPES[S.proIdx].cle} skipped`); S.proIdx++; S.proStable = 0; S.proPause = Date.now() + 1500; if (S.proIdx >= PRO_ETAPES.length) finFace(); }
function analyserPro(E) {
  const et = PRO_ETAPES[S.proIdx]; if (!et) return;
  E.msg = et.titre; E.detail = et.aide;
  if (S.extraOccupe || (S.proPause && Date.now() < S.proPause)) return;
  const v = vignette(), mvt = ecartV(v, S.proPrec); S.proPrec = v;
  if (mvt < 1.2) S.proStable++; else S.proStable = 0;
  // a new photo once the picture differs from the last one taken (the lamp has moved) and has been still for ~0.8 s
  const change = S.proIdx === 0 || ecartV(v, S.proRef) > (et.uv ? 4 : 2.5);
  if (S.proStable >= 8 && change) {
    E.ok = true; S.extraOccupe = true;
    (async () => {
      try { await prendreExtra(`pro-${et.cle}`, { etape: et.cle }); S.proRef = v; S.proIdx++; S.proStable = 0; S.proPause = Date.now() + 1200;
        if (S.proIdx >= PRO_ETAPES.length) finFace(); }
      catch (e) { journal('pro view: ' + (e.message || e)); } finally { S.extraOccupe = false; }
    })();
  } else if (S.proStable < 8 && mvt >= 1.2) E.detail = S.proIdx === 0 ? 'Keep the phone still on its stand, or tap Take photo.' : 'Hold the lamp still, or tap Take photo.';
  else if (!change) E.detail = et.aide;
}
function cadrePro(x, r, bas) {
  /* where the card should be: big in the picture (close = more detail), whole card inside */
  const hDispo = r.height - bas - 24, hh = Math.min(hDispo * 0.92, (r.width * 0.86) / 0.714), ww = hh * 0.714, X0 = (r.width - ww) / 2, Y0 = bas + 12 + (hDispo - hh) / 2;
  x.save(); x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 3; x.setLineDash([10, 8]); x.beginPath(); x.roundRect ? x.roundRect(X0, Y0, ww, hh, 12) : x.rect(X0, Y0, ww, hh); x.stroke(); x.setLineDash([]);
  x.font = '600 13px Inter, sans-serif'; x.textAlign = 'center'; x.fillStyle = 'rgba(0,0,0,.55)'; const t = 'Card inside this frame, as big as possible'; const tw = x.measureText(t).width + 16;
  x.fillRect(r.width / 2 - tw / 2, Y0 + hh - 30, tw, 22); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(t, r.width / 2, Y0 + hh - 19); x.restore();
}
function dessinerPro(x, r, bas = 0) {
  cadrePro(x, r, bas);
  x.save(); const sc = 0.5; x.translate(r.width - 300 * sc - 8, (() => { const hd = document.querySelector('#vue header'); return Math.round((hd ? hd.getBoundingClientRect().bottom : 50) + 4); })()); x.scale(sc, sc); r = { width: 300, height: 200 / sc }; bas = -10;
  const W = 300, H = 200, X = 0, Y = 0, et = PRO_ETAPES[S.proIdx] || {};
  x.save(); x.fillStyle = 'rgba(0,0,0,.62)'; x.beginPath(); x.roundRect ? x.roundRect(X, Y, W, H, 14) : x.rect(X, Y, W, H); x.fill();
  const cx = X + W / 2, cy = Y + H / 2 - 6, cw = 52, ch = 74, R = 78;
  x.strokeStyle = '#f3f4f6'; x.lineWidth = 2; x.strokeRect(cx - cw / 2, cy - ch / 2, cw, ch);
  x.fillStyle = 'rgba(255,255,255,.7)'; x.font = '600 19px Inter, sans-serif'; x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillText('card', cx, cy);
  if (et.cle === 'transparence' || et.cle === 'uv') { // one photo: lamp under the card, or UV lamp above it
    const uv = et.cle === 'uv', col = uv ? '#B57BFF' : '#FFB224', ly = uv ? cy - ch / 2 - 26 : cy + ch / 2 + 26;
    x.fillStyle = col; x.beginPath(); x.arc(cx, ly, 9, 0, 7); x.fill(); x.strokeStyle = col; x.lineWidth = 2;
    for (const dx of [-18, 0, 18]) { x.beginPath(); x.moveTo(cx + dx * 0.4, ly + (uv ? 10 : -10)); x.lineTo(cx + dx, uv ? cy - ch / 2 - 2 : cy + ch / 2 + 2); x.stroke(); }
    x.fillStyle = 'rgba(255,255,255,.85)'; x.textAlign = 'left'; x.fillText(`Photo ${Math.min(S.proIdx + 1, PRO_ETAPES.length)} / ${PRO_ETAPES.length}`, X + 12, Y + 16);
    x.fillText(uv ? 'UV above · 1 photo' : 'lamp under · 1 photo', X + 12, Y + H - 14); x.restore(); x.restore(); return;
  }
  // the 8 lamp positions around the card, seen from above (1 = bottom, then clockwise)
  for (let i = 0; i < 8; i++) { const a = Math.PI / 2 + i * Math.PI / 4, px = cx + Math.cos(a) * R * 0.95, py = cy + Math.sin(a) * R * 0.75, fait = S.proIdx > i + 1, cour = et.led === i;
    x.fillStyle = fait ? '#FFB224' : cour ? '#FFFFFF' : 'rgba(255,255,255,.3)'; x.beginPath(); x.arc(px, py, cour ? 9 : 6, 0, 7); x.fill();
    if (cour) { x.strokeStyle = 'rgba(255,176,32,.8)'; x.lineWidth = 2; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (cx - px) * 0.55, py + (cy - py) * 0.55); x.stroke(); } }
  x.fillStyle = 'rgba(255,255,255,.85)'; x.textAlign = 'left'; x.fillText(`Photo ${Math.min(S.proIdx + 1, PRO_ETAPES.length)} / ${PRO_ETAPES.length}`, X + 12, Y + 16);
  x.fillText(et.led != null ? 'lamp on the table' : 'no lamp', X + 12, Y + H - 14);
  x.restore(); x.restore();
}

/* ---------- Deep scan (test): low-angle sweep and side lamp, to find which views reveal creases and edge damage ---------- */
const BAL_ANGLES = [30, 45, 60, 70, 78, 85], BAL_COTES = ['bottom', 'right', 'top', 'left'];
function debutBalayage() {
  S.phase = 'balayage'; S.balCote = 0; S.balIdx = 0; S.extraOccupe = false; S.balPause = Date.now() + 2500;
  if (inclinaison == null) journal('deep scan: no gyroscope reading (permission refused?)');
  regleLampe(true); $('#btnTerminer').textContent = 'Skip this side'; $('#btnTerminer').disabled = false;
  etape('Deep scan', 'Low angles: 4 sides');
}
function passerBalayage() { journal(`sweep side ${S.balCote} skipped at ${S.balIdx}`); suivantCoteBal(); }
function suivantCoteBal() { S.balCote++; S.balIdx = 0; S.balPause = Date.now() + 6000; if (S.balCote >= 4) { proActif() ? debutPro() : finFace(); } else etape('Turn the card', 'A quarter turn, then lower the phone again'); }
const attendre = ms => new Promise(r => setTimeout(r, ms));
async function prendreExtra(nom, info) {
  const c = copieVideo(2200), blob = await versBlob(c, 0.9); c.width = c.height = 0;
  S.extras.push({ nom, blob, ...info }); journal(`deep view ${nom}`);
}
function analyserExtra(E) {
  if (S.phase === 'lumext') {
    E.msg = `Side lamp ${S.extIdx + 1} / 4: lamp on the ${COTES_LAMPE[S.extIdx]} side`;
    E.detail = 'Phone light off, phone flat above the card. The lamp rests on the table 20–30 cm away, low, its light skimming across the card. The card does not move. Tap the button to take the photo.';
    E.ok = inclinaison == null || inclinaison < 12; return;
  }
  const cible = BAL_ANGLES[S.balIdx], t = inclinaison, maint = Date.now();
  const recent = inclHist.filter(([d]) => maint - d < 400).map(x => x[1]), stable = recent.length >= 3 && Math.max(...recent) - Math.min(...recent) < 2.5;
  E.msg = S.balIdx === 0 ? 'Phone above the card, a little tilted toward you' : S.balIdx >= 4 ? 'Lower still, almost down to the table' : 'Now lower the phone slowly toward the table';
  E.detail = `Keep the card in the middle of the screen, close but sharp. Photo ${S.balIdx + 1} of ${BAL_ANGLES.length}${t != null ? ` · tilt now ${Math.round(t)}°, next at ${cible}°` : ''}.`;
  if (S.balPause && Date.now() < S.balPause) { E.msg = S.balCote ? 'Turn the card a quarter turn on the table' : 'Side sweep: 4 times, one per edge of the card'; E.detail = S.balCote ? 'The next edge now faces you. Then hold the phone above the card again.' : 'The card stays flat on the table, one edge facing you. You hold the phone above it, then lower it slowly toward the table, like in the drawing below.'; return; }
  if (t == null || S.extraOccupe) return;
  if (Math.abs(t - cible) <= 3 && stable) {
    E.ok = true; S.extraOccupe = true;
    (async () => {
      try {
        const base = `balayage-${S.balCote + 1}-${cible}`;
        await prendreExtra(`${base}-lampe`, { angle: Math.round(t), lampe: true });
        await regleLampe(false); await attendre(450);
        await prendreExtra(`${base}-sans`, { angle: Math.round(inclinaison ?? t), lampe: false });
        await regleLampe(true); await attendre(250);
        S.balIdx++; if (S.balIdx >= BAL_ANGLES.length) suivantCoteBal();
      } catch (e) { journal('deep view: ' + (e.message || e)); } finally { S.extraOccupe = false; }
    })();
  } else if (t > cible + 3) { E.msg = 'Too low: raise the phone a little, then lower it slowly again'; }
}
function debutLumExt() {
  S.phase = 'lumext'; S.extIdx = 0; regleLampe(false);
  $('#btnTerminer').textContent = 'Take photo'; $('#btnTerminer').disabled = false;
  etape('Side lamp', 'Phone light off · a lamp at the side');
}
/* side lamp: the card and the phone stay still, the lamp goes round (top, right, bottom, left as seen on the screen): the 4 photos line up */
const COTES_LAMPE = ['top', 'right', 'bottom', 'left'];
async function photoLumExt() {
  if (S.extraOccupe) return; S.extraOccupe = true;
  try { await prendreExtra(`lampe-cote-${S.extIdx + 1}`, { angle: inclinaison != null ? Math.round(inclinaison) : null, cote_lampe: COTES_LAMPE[S.extIdx], carte_fixe: true }); S.extIdx++;
    if (S.extIdx >= 4) { S.extraOccupe = false; return proActif() ? debutPro() : finFace(); } etape('Move the lamp', `Next: the ${COTES_LAMPE[S.extIdx]} side · the card stays still`); } finally { S.extraOccupe = false; }
}

/* ---------- Autograph views: taken by hand with the button, kept as photos for the autograph grade (to come) ---------- */
const SIG_ETAPES = [
  { cle: 'ensemble', titre: 'Whole card', aide: 'Card flat on the table, signature side up, the whole card in the picture. Phone light off.', lampe: false, seul: true },
  { cle: 'proche', titre: 'Signature close up', aide: 'Phone straight above the signature, as close as it stays sharp, the whole signature in the picture. Phone light off.', lampe: false },
  { cle: 'lumiere', titre: 'Signature with the light', aide: 'Same view with the phone light on: it shows smudges, fading and gaps in the ink.', lampe: true },
  { cle: 'rasant', titre: 'Signature at a low angle', aide: 'Light on. Lower the phone toward the table (about 30°), signature in the middle of the screen: the light skims the ink and shows the pen groove.', lampe: true },
  { cle: 'uv', titre: 'Signature under UV', aide: 'Room dark, phone light off, UV lamp shining on the signature.', lampe: false, pro: true }];
const etapesSig = () => SIG_ETAPES.filter(e => (!e.seul || S.aNoter === 'auto') && (!e.pro || proActif()));
function debutSignature() {
  S.phase = 'signature'; S.sigIdx = 0; const e = etapesSig()[0]; regleLampe(e.lampe);
  $('#titre').textContent = 'Autograph'; $('#btnTerminer').textContent = 'Take photo'; $('#btnTerminer').disabled = false;
  etape('Autograph', S.aNoter === 'auto' ? 'A few photos of the signature' : 'Now a few photos of the signature');
}
function analyserSignature(E) {
  const L = etapesSig(), e = L[S.sigIdx]; if (!e) return;
  E.msg = `${e.titre} · ${S.sigIdx + 1} / ${L.length}`; E.detail = e.aide + ' Then tap “Take photo”.'; E.ok = true;
}
async function photoSignature() {
  if (S.extraOccupe) return; const L = etapesSig(), e = L[S.sigIdx]; if (!e) return; S.extraOccupe = true;
  try {
    const c = copieVideo(2400), blob = await versBlob(c, 0.92); c.width = c.height = 0;
    S.sig.push({ nom: `signature-${e.cle}`, blob, lampe: !!lampe, angle: inclinaison != null ? Math.round(inclinaison) : null }); journal(`autograph view ${e.cle}`);
    S.sigIdx++;
    if (S.sigIdx >= L.length) { S.sigFait = true; regleLampe(false); S.extraOccupe = false; return finSignature(); }
    const n = L[S.sigIdx]; await regleLampe(n.lampe); etape(n.titre, `${S.sigIdx + 1} / ${L.length}`);
  } finally { S.extraOccupe = false; }
}
function finSignature() {
  if (S.aNoter === 'auto') { clearInterval(boucle); boucle = null; etape('Autograph', 'Captured · saving'); setTimeout(enregistrerSignatureSeule, 1300); return; }
  S.phase = 'cercle'; finFace(); // card + auto: back to the end of the front side, then the flip
}
/* Autograph only: no 360 Scan, so no card grade. The photos are kept with the scan for the autograph grade. */
async function enregistrerSignatureSeule() {
  fermerCamera();
  const ens = S.sig.find(x => x.nom === 'signature-ensemble') || S.sig[0];
  let miniB = null; try { const bmp = await createImageBitmap(ens.blob), t = document.createElement('canvas'); t.width = bmp.width; t.height = bmp.height; t.getContext('2d').drawImage(bmp, 0, 0); miniB = await versBlob(mini(t), 0.8); t.width = t.height = 0; } catch (e) { console.error(e); }
  S.resultat = { categorie: S.categorie || '', images: [ens.blob], minis: [miniB || ens.blob], surfaces: {}, coins: {}, bords: {}, centrage: null, notes: null, faces: ['recto'], capture: [], incomplet: false, brut: [],
    diag: { ...S.diag, duree_s: Math.round((Date.now() - S.debut) / 1000) }, annotes: {}, mesures: null, empreinte: null };
  S.assemble = true;
  try { await DB.put(enregistrement({})); } catch (e) { $('#errCam').textContent = 'Could not save on the phone: ' + (e.message || e); }
  afficherFiche();
}

/* ---------- End of a side, flip ---------- */
/* Raw images of finished sides are stored right away: if assembly fails (memory), nothing is lost. */
let brouillonEnCours = Promise.resolve();
function sauverBrouillon() {
  const S0 = S;
  brouillonEnCours = brouillonEnCours.then(async () => {
    try {
      const faces = S0.faces.filter(Boolean);
      for (const F of faces) if (!F.brut) {
        const b = [];
        const garde = async (z, nom, q) => { z.blob = await versBlob(z.canvas, q); b.push({ nom, blob: z.blob }); };
        for (const [id, vu] of Object.entries(F.vues)) await garde(vu, `${F.nom}-${id}.jpg`, id === 'centre' ? 0.92 : 0.88);
        for (const [j, c] of (F.coins || []).entries()) if (c) await garde(c, `${F.nom}-coin-${j + 1}.jpg`, 0.92);
        for (const [j, c] of (F.bords || []).entries()) if (c) await garde(c, `${F.nom}-bord-${j + 1}.jpg`, 0.92);
        for (const [j, c] of (F.rasants || []).entries()) if (c) await garde(c, `${F.nom}-rasant-${j + 1}.jpg`, 0.9);
        for (const [j, e] of (F.echecs || []).entries()) await garde(e, `${F.nom}-echec-${j + 1}.jpg`, 0.85);
        for (const x of F.extras || []) if (x.blob) b.push({ nom: `${F.nom}-${x.nom}.jpg`, blob: x.blob });
        F.brut = b; F.centreBlob = b[0].blob; F.miniBlob = await versBlob(mini(F.vues.centre.canvas), 0.8);
        /* iPhone memory: a finished side waits as JPEG files, not as images in memory. Without this, the second side ran out
           of memory and its images came out black. It is decoded again, one side at a time, for the assembly. */
        enFichiers(F);
      }
      if (S0.assemble) return;
      await DB.put({ id: S0.idFiche, type, cree: new Date(S0.debut).toISOString(), faces: faces.map(f => f.nom), images: faces.map(f => f.centreBlob), mini: faces.map(f => f.miniBlob),
        brouillon: true, incomplet: true, champs: {}, brut: faces.flatMap(f => f.brut), diag: S0.diag, version_app: APP_VERSION });
    } catch (e) { console.error(e); journal('draft: ' + (e.message || e)); }
  });
  return brouillonEnCours;
}
const elementsFace = F => [...Object.values(F.vues), ...(F.coins || []), ...(F.bords || []), ...(F.rasants || []), ...(F.echecs || [])].filter(z => z && z.canvas);
function enFichiers(F) { for (const z of elementsFace(F)) if (z.blob) { z.canvas.width = z.canvas.height = 0; z.enFichier = true; } }
async function restaurer(F) {
  for (const z of elementsFace(F)) if (z.enFichier && z.blob) {
    const bmp = await createImageBitmap(z.blob); z.canvas.width = bmp.width; z.canvas.height = bmp.height; z.canvas.getContext('2d').drawImage(bmp, 0, 0); bmp.close && bmp.close(); z.enFichier = false;
  }
}
function stockerFace() {
  S.faces[S.face] = { nom: TYPES[type].faces[S.face], vues: S.vues, lampe: S.lampeCercle, coins: S.coinVues, bords: S.bordVues, rasants: S.rasVues, extras: S.extras, ticks: S.ticks.size, empreinte: S.empreinteFace, echecs: S.echecsGardes, feuille: S.feuille, etui: S.etui, fond: S.fond };
}
function finFace() { $('#btnPhotoPro').hidden = true;
  if (!S.vues.centre || !['cercle', 'cadre', 'rasant', 'balayage', 'lumext', 'pro'].includes(S.phase)) return;
  if (S.face === 0 && !S.sigFait) return debutSignature(); // card + auto: the signature views, before the flip
  regleLampe(false); stockerFace(); journal(`side ${S.faces[S.face].nom} finished (${S.ticks.size} segments)`);
  sauverBrouillon();
  if (S.face + 1 < TYPES[type].faces.length) {
    S.phase = 'retourner'; S.debutRetour = performance.now(); S.vuDisparu = false; S.retStable = 0;
    etape('Surface', 'Captured · analysing');
    $('#consigne2').textContent = type === 'carte' ? 'Flip the card' : 'Flip the slab';
    setTimeout(() => { if (S && S.phase === 'retourner') $('#retourne').hidden = false; }, 1300);
    $('#consigne').textContent = ''; $('#detail').textContent = '';
  } else { clearInterval(boucle); boucle = null; etape('Surface', 'Captured · analysing'); setTimeout(assemblerTout, 1300); }
}
function retourFait() { if (!S || S.phase !== 'retourner') return; $('#retourne').hidden = true; S.retStable = 0; journal('back side detected'); nouvelleFace(S.face + 1); pauseJusqua = Date.now() + 1500; }
function retournement(det) {
  const ecoule = performance.now() - S.debutRetour;
  if (!det.formatOk || det.confiance < 0.45) { S.vuDisparu = true; S.retStable = 0; return; }
  if (ecoule < 2800) return;
  /* The other side must really be there (a different picture), and still for about a second: lifting the card
     with the phone on a stand used to start the back while the front was still showing. */
  const e = ecart(empreinte(petit, det.quad), S.faces[S.face].empreinte);
  if (e > 22 || (S.vuDisparu && e > 12)) S.retStable = (S.retStable || 0) + 1; else S.retStable = 0;
  if (S.retStable >= 8) retourFait();
}

/* ---------- Drawing the viewfinder ---------- */
function dessiner(E) {
  const cv = $('#overlay'), v = $('#video'), r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, r.width, r.height);
  $('#vue').dataset.phase = S ? S.phase : ''; $('#vue').dataset.coin = S ? S.coinIdx : ''; $('#vue').dataset.bord = S ? S.bordIdx : ''; $('#vue').dataset.ras = S ? S.rasIdx : '';
  $('#consigne').textContent = E.msg; $('#consigne').style.color = E.ok ? 'var(--ok)' : 'var(--ink)'; $('#detail').textContent = E.detail;
  if (!v.videoWidth || !S || S.phase === 'retourner') return;
  const { P } = projection(), g = cadreCible(r);
  const basCroquis = croquis(x, r);
  if (S.phase === 'balayage') return dessinerBalayage(x, r);
  if (S.phase === 'pro') return dessinerPro(x, r, basCroquis);
  if (S.phase === 'lumext' || S.phase === 'signature') return;
  if (S.phase === 'coins') return dessinerCoin(x, r, E, P);
  if (S.phase === 'bords') return dessinerBord(x, r, E, P);
  let cibleTick = null;
  if (S.phase === 'cercle') {
    const libres = [...Array(R.ticks).keys()].filter(i => !S.ticks.has(i));
    if (libres.length) {
      const cur = E.dir ? ((E.dir.a / (2 * Math.PI)) * R.ticks + R.ticks) % R.ticks : (S.derniereCible ?? 0);
      cibleTick = libres.sort((a, b) => Math.min(Math.abs(a - cur), R.ticks - Math.abs(a - cur)) - Math.min(Math.abs(b - cur), R.ticks - Math.abs(b - cur)))[0];
      S.derniereCible = cibleTick;
    }
  }
  const C = S.phase === 'rasant' ? cadreIncline(g, RAS_DIRS[S.rasIdx], 0.55) : cibleTick == null ? cadreIncline(g, 0, 0) : cadreIncline(g, cibleTick / R.ticks * 2 * Math.PI, 0.2);
  x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.rect(0, 0, r.width, r.height); C.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.closePath(); x.fill('evenodd');
  x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 4; x.lineCap = 'round'; x.lineJoin = 'round';
  for (let i = 0; i < 4; i++) {
    const p = C[i], a = C[(i + 3) % 4], b = C[(i + 1) % 4], f = 0.16;
    x.beginPath(); x.moveTo(p[0] + (a[0] - p[0]) * f, p[1] + (a[1] - p[1]) * f); x.lineTo(...p); x.lineTo(p[0] + (b[0] - p[0]) * f, p[1] + (b[1] - p[1]) * f); x.stroke();
  }
  if (S.phase === 'cadre' && S.plats) {
    const gx = g.cx - g.w / 2, gy = g.cy - g.h / 2, per = 2 * (g.w + g.h), lon = per * Math.min(1, S.plats / R.platRequis);
    x.strokeStyle = '#FFB224'; x.lineWidth = 6; x.setLineDash([lon, per]); x.beginPath(); x.moveTo(g.cx, gy); x.lineTo(gx + g.w, gy); x.lineTo(gx + g.w, gy + g.h); x.lineTo(gx, gy + g.h); x.lineTo(gx, gy); x.lineTo(g.cx, gy); x.stroke(); x.setLineDash([]);
  }
  if (E.q) {
    const pts = E.q.map(P);
    x.strokeStyle = E.ok ? '#3DDC97' : '#FFB224'; x.lineWidth = E.ok ? 4 : 3; x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.closePath(); x.stroke();
  }
  if (S.phase === 'rasant') { // big arrow toward the side to tilt to, and progress dots
    const a = RAS_DIRS[S.rasIdx], ax = g.cx + Math.cos(a) * (g.w / 2 + 34), ay = g.cy + Math.sin(a) * (g.h / 2 + 34);
    x.fillStyle = '#ffffff'; x.save(); x.translate(ax, ay); x.rotate(a); x.beginPath(); x.moveTo(22, 0); x.lineTo(-12, -16); x.lineTo(-12, 16); x.closePath(); x.fill(); x.restore();
    for (let i = 0; i < 4; i++) { x.fillStyle = S.rasVues[i] ? '#FFB224' : i === S.rasIdx ? '#ffffff' : 'rgba(255,255,255,.35)'; x.beginPath(); x.arc(g.cx - 33 + i * 22, g.cy + g.h / 2 + 22, 7, 0, 7); x.fill(); }
    return;
  }
  if (S.phase !== 'cercle') return;
  const rx = Math.min(g.w / 2 + 30, r.width / 2 - 12), ry = Math.min(g.h / 2 + 30, r.height / 2 - 12);
  const pos = (a, d = 0) => [g.cx + Math.cos(a) * (rx + d), g.cy + Math.sin(a) * (ry + d)];
  for (let i = 0; i < R.ticks; i++) {
    const a = i / R.ticks * 2 * Math.PI, lit = S.ticks.has(i), [x0, y0] = pos(a, -7), [x1, y1] = pos(a, 7);
    x.strokeStyle = lit ? '#FFB224' : 'rgba(255,255,255,.4)'; x.lineWidth = lit ? 7 : 5; x.lineCap = 'round';
    x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke();
  }
  if (cibleTick != null) {
    const a = cibleTick / R.ticks * 2 * Math.PI, [ax, ay] = pos(a, -30);
    x.fillStyle = '#ffffff'; x.save(); x.translate(ax, ay); x.rotate(a); x.beginPath(); x.moveTo(16, 0); x.lineTo(-9, -11); x.lineTo(-9, 11); x.closePath(); x.fill(); x.restore();
  }
  if (E.dir) {
    const m = Math.min(1, E.dir.m / R.tickMax), px = g.cx + Math.cos(E.dir.a) * m * rx, py = g.cy + Math.sin(E.dir.a) * m * ry;
    x.fillStyle = E.dir.m >= R.tickMin && E.dir.m <= R.tickMax ? '#3DDC97' : '#FFB224'; x.beginPath(); x.arc(px, py, 10, 0, 7); x.fill();
  }
}
/* Small sketch top left: the card, corners/edges done (green) and the current target (orange), and the steps. */
function croquis(x, r) {
  const hd = document.querySelector('#vue header'), w = 22, h = 31, x0 = 12, y0 = Math.round((hd ? hd.getBoundingClientRect().bottom : 50) + 4);
  const etapes = type === 'carte' ? [['cadre', '1 · flat'], ['coins', '2 · 4 corners'], ['bords', '3 · 4 edges'], ['cercle', '4 · circle'], ['rasant', '5 · low light'], ...(approfondi() ? [['balayage', '6 · side sweep']] : []), ...(proActif() ? [['pro', (approfondi() ? '7' : '6') + ' · pro lights']] : []), ...(S.aNoter && S.aNoter !== 'carte' ? [['signature', 'autograph']] : [])] : [['cadre', '1 · flat'], ['cercle', '2 · circle']];
  const hP = h + 12;
  x.save(); x.fillStyle = 'rgba(0,0,0,.55)'; x.beginPath(); x.roundRect ? x.roundRect(x0 - 6, y0 - 6, w + 12 + 128, hP, 8) : x.rect(x0 - 6, y0 - 6, w + 140, hP); x.fill();
  x.strokeStyle = '#f3f4f6'; x.lineWidth = 2; x.strokeRect(x0, y0, w, h);
  const pts = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]];
  if (['coins', 'bords', 'cercle', 'rasant'].includes(S.phase)) pts.forEach((p, i) => {
    const fait = S.coinVues[i], cour = S.phase === 'coins' && i === S.coinIdx;
    if (!fait && !cour) return;
    x.fillStyle = cour ? '#FFB224' : '#3DDC97'; x.beginPath(); x.arc(p[0], p[1], cour ? 6 + 2 * Math.sin(Date.now() / 150) : 5, 0, 7); x.fill();
  });
  if (['bords', 'cercle', 'rasant'].includes(S.phase)) {
    const seg = [[[x0 + 8, y0], [x0 + w - 8, y0]], [[x0 + w, y0 + 10], [x0 + w, y0 + h - 10]], [[x0 + 8, y0 + h], [x0 + w - 8, y0 + h]], [[x0, y0 + 10], [x0, y0 + h - 10]]];
    seg.forEach((s, j) => { const fait = S.bordVues[j], cour = S.phase === 'bords' && j === S.bordIdx; if (!fait && !cour) return; x.strokeStyle = cour ? '#FFB224' : '#3DDC97'; x.lineWidth = cour ? 5 : 4; x.beginPath(); x.moveTo(...s[0]); x.lineTo(...s[1]); x.stroke(); });
  }
  const idx = Math.max(0, etapes.findIndex(e => e[0] === S.phase));
  x.font = '600 12px Inter, sans-serif'; x.textBaseline = 'top';
  const cour = (etapes[idx] || etapes[0])[1].replace(/^\d+ · /, '');
  x.fillStyle = 'rgba(255,255,255,.6)'; x.fillText(`Step ${idx + 1} of ${etapes.length}`, x0 + w + 10, y0);
  x.fillStyle = '#ffffff'; x.font = '700 13px Inter, sans-serif'; x.fillText(cour, x0 + w + 10, y0 + 15);
  x.restore(); return y0 - 6 + hP;
}
/* Deep scan sweep: a side view (table, card, phone moving down along an arc) and a top view (which edge faces you) */
function dessinerBalayage(x, r) {
  const W = 360, H = 190, X = 0, Y = 0, SC = 0.55;
  x.save(); x.translate(r.width - W * SC - 8, (() => { const hd = document.querySelector('#vue header'); return Math.round((hd ? hd.getBoundingClientRect().bottom : 50) + 4); })()); x.scale(SC, SC);
  x.save(); x.fillStyle = 'rgba(0,0,0,.62)'; x.beginPath(); x.roundRect ? x.roundRect(X, Y, W, H, 14) : x.rect(X, Y, W, H); x.fill();
  // side view: table line, the card lying flat, the phone along an arc from above to table level
  const tx = X + W * 0.62, ty = Y + H - 34, R = H - 70;
  x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 2; x.beginPath(); x.moveTo(X + 14, ty); x.lineTo(X + W - 14, ty); x.stroke();
  x.fillStyle = '#FFB224'; x.fillRect(tx - 28, ty - 5, 56, 5); // the card, edge facing the viewer side (left)
  x.fillStyle = 'rgba(255,255,255,.7)'; x.font = '600 11px Inter, sans-serif'; x.textBaseline = 'top'; x.fillText('card', tx - 12, ty + 4); x.fillText('table', X + W - 46, ty + 4);
  // arc and the angle marks (phone tilt 30°→85° ≈ view from 60° down to 5° above the table)
  x.strokeStyle = 'rgba(255,255,255,.35)'; x.setLineDash([4, 5]); x.beginPath(); x.arc(tx, ty, R, Math.PI * 1.5, Math.PI * 1.03, true); x.stroke(); x.setLineDash([]);
  const pos = a => { const e = (90 - a) * Math.PI / 180; return [tx - R * Math.cos(e), ty - R * Math.sin(e), e]; };
  BAL_ANGLES.forEach((a, i) => { const [px, py] = pos(a); x.fillStyle = i < S.balIdx ? '#FFB224' : i === S.balIdx ? '#ffffff' : 'rgba(255,255,255,.35)'; x.beginPath(); x.arc(px, py, i === S.balIdx ? 6 : 4, 0, 7); x.fill(); });
  // the phone: animated from the top down to table level, camera looking at the card
  const t = inclinaison != null ? Math.max(0, Math.min(88, inclinaison)) : 30 + ((Date.now() / 40) % 58);
  const [px, py, e] = pos(t); x.save(); x.translate(px, py); x.rotate(Math.atan2(ty - 4 - py, tx - 20 - px));
  x.fillStyle = '#e5e7eb'; x.fillRect(-4, -22, 8, 44); x.fillStyle = '#FFB224'; x.fillRect(2, -14, 3, 6); x.restore();
  x.strokeStyle = 'rgba(255,176,32,.8)'; x.lineWidth = 2; x.beginPath(); x.moveTo(px, py); x.lineTo(tx - 20, ty - 4); x.stroke();
  // top view: the card seen from above, the edge to check (facing you) in orange, with "you" below it
  const cw = 34, ch = 48, cx0 = X + 22, cy0 = Y + 16; x.strokeStyle = '#f3f4f6'; x.lineWidth = 2; x.strokeRect(cx0, cy0, cw, ch);
  x.strokeStyle = '#FFB224'; x.lineWidth = 5; x.beginPath(); x.moveTo(cx0 + 4, cy0 + ch); x.lineTo(cx0 + cw - 4, cy0 + ch); x.stroke();
  x.fillStyle = '#fff'; x.font = '600 12px Inter, sans-serif'; x.fillText('you', cx0 + 6, cy0 + ch + 6);
  x.fillStyle = 'rgba(255,255,255,.85)'; x.fillText(`Side ${S.balCote + 1} / 4`, cx0 + cw + 12, cy0 + 2);
  x.fillStyle = 'rgba(255,255,255,.6)'; x.fillText('photos are taken', cx0 + cw + 12, cy0 + 20); x.fillText('by themselves', cx0 + cw + 12, cy0 + 34);
  x.restore(); x.restore();
}
function dessinerCoin(x, r, E, P) {
  const i = S.coinIdx, [cx, cy] = cibleCoin(r, i), L = Math.min(r.width, r.height) * 0.28, sx = SX[i], sy = SY[i];
  x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.rect(0, 0, r.width, r.height); x.rect(Math.min(cx, sx > 0 ? r.width : 0), Math.min(cy, sy > 0 ? r.height : 0), Math.abs((sx > 0 ? r.width : 0) - cx), Math.abs((sy > 0 ? r.height : 0) - cy)); x.fill('evenodd');
  x.strokeStyle = E.ok ? '#3DDC97' : 'rgba(255,255,255,.95)'; x.lineWidth = 7; x.lineCap = 'round'; x.lineJoin = 'round';
  x.beginPath(); x.moveTo(cx + sx * L, cy); x.lineTo(cx, cy); x.lineTo(cx, cy + sy * L); x.stroke();
  if (E.coin && E.coin.pt) {
    const p = P(E.coin.pt), ln = L * 1.1;
    const dv = [E.coin.v.a * sy, sy], dh = [sx, E.coin.h.a * sx], nv = Math.hypot(...dv), nh = Math.hypot(...dh);
    x.strokeStyle = E.ok ? '#3DDC97' : '#FFB224'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(p[0] + dh[0] / nh * ln, p[1] + dh[1] / nh * ln); x.lineTo(...p); x.lineTo(p[0] + dv[0] / nv * ln, p[1] + dv[1] / nv * ln); x.stroke();
    x.fillStyle = x.strokeStyle; x.beginPath(); x.arc(p[0], p[1], 6, 0, 7); x.fill();
  }
}
function dessinerBord(x, r, E, P) {
  const j = S.bordIdx, [cx, cy] = cibleBord(r, j), horiz = j === 0 || j === 2, L = Math.min(r.width, r.height) * 0.42;
  // shade the side where the card is not; white line where the edge goes; small arrow toward the card
  x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath();
  if (j === 0) x.rect(0, 0, r.width, cy); else if (j === 2) x.rect(0, cy, r.width, r.height - cy); else if (j === 1) x.rect(cx, 0, r.width - cx, r.height); else x.rect(0, 0, cx, r.height);
  x.fill();
  x.strokeStyle = E.ok ? '#3DDC97' : 'rgba(255,255,255,.95)'; x.lineWidth = 7; x.lineCap = 'round';
  x.beginPath(); if (horiz) { x.moveTo(cx - L, cy); x.lineTo(cx + L, cy); } else { x.moveTo(cx, cy - L); x.lineTo(cx, cy + L); } x.stroke();
  const d = [[0, 1], [-1, 0], [0, -1], [1, 0]][j], ax = cx + d[0] * 34, ay = cy + d[1] * 34;
  x.fillStyle = 'rgba(255,255,255,.8)'; x.save(); x.translate(ax, ay); x.rotate(Math.atan2(d[1], d[0])); x.beginPath(); x.moveTo(12, 0); x.lineTo(-7, -9); x.lineTo(-7, 9); x.closePath(); x.fill(); x.restore();
  if (E.bord && E.bord.pt && E.bord.ligne) {
    const p = P(E.bord.pt); x.strokeStyle = E.ok ? '#3DDC97' : '#FFB224'; x.lineWidth = 3;
    x.beginPath(); if (horiz) { x.moveTo(p[0] - L, p[1] - E.bord.ligne.a * L); x.lineTo(p[0] + L, p[1] + E.bord.ligne.a * L); } else { x.moveTo(p[0] - E.bord.ligne.a * L, p[1] - L); x.lineTo(p[0] + E.bord.ligne.a * L, p[1] + L); } x.stroke();
  }
}

/* ---------- Assembly ---------- */
function estNoir(cv) { try { const t = document.createElement('canvas'); t.width = t.height = 16; const x = t.getContext('2d'); x.drawImage(cv, 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; t.width = t.height = 0; return s / (d.length / 4) < 6; } catch (e) { return false; } }
/* Unsharp mask, mild: out = p + 0.7 (p - blur), blur = two passes of a 3 px box. Corrects the softness of a phone photo
   resampled to the card format without inventing detail (no change of colour, no smoothing). */
function accentuer(src, force = 0.7) {
  const w = src.width, h = src.height, out = document.createElement('canvas'); out.width = w; out.height = h;
  const cx = out.getContext('2d'); cx.drawImage(src, 0, 0); const im = cx.getImageData(0, 0, w, h), d = im.data;
  const n = w * h, a = new Float32Array(n), b = new Float32Array(n);
  for (let ch = 0; ch < 3; ch++) {
    for (let i = 0; i < n; i++) a[i] = d[i * 4 + ch];
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) b[o + x] = (a[o + Math.max(0, x - 1)] + a[o + x] + a[o + Math.min(w - 1, x + 1)]) / 3; }
      for (let y = 0; y < h; y++) { const o = y * w, up = Math.max(0, y - 1) * w, dn = Math.min(h - 1, y + 1) * w; for (let x = 0; x < w; x++) a[o + x] = (b[up + x] + b[o + x] + b[dn + x]) / 3; }
    }
    for (let i = 0; i < n; i++) { const p = d[i * 4 + ch], v = p + force * (p - a[i]); d[i * 4 + ch] = v < 0 ? 0 : v > 255 ? 255 : v; }
  }
  cx.putImageData(im, 0, 0); return out;
}
const versBlob = (c, q = 0.92) => new Promise(ok => { try { if (!c || !c.width || !c.height) return ok(null); c.toBlob(b => ok(b && b.size > 200 ? b : null), 'image/jpeg', q); } catch (e) { ok(null); } });
/* thumbnail rebuilt from the full picture when the first one failed */
async function miniDe(blob) { try { const b = await createImageBitmap(blob), k = 300 / b.height, t = document.createElement('canvas'); t.height = 300; t.width = Math.round(b.width * k); t.getContext('2d').drawImage(b, 0, 0, t.width, t.height); const m = await versBlob(t, 0.8); t.width = t.height = 0; b.close && b.close(); return m || blob; } catch (e) { return blob; } }
function mini(c) { const t = document.createElement('canvas'), k = 300 / c.height; t.height = 300; t.width = Math.round(c.width * k); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height); return t; }
async function assemblerTout() {
  $('#retourne').hidden = true; $('#consigne').textContent = 'Building your report…'; $('#detail').textContent = 'A few seconds.';
  fermerCamera();
  try { localStorage.setItem('assemblage', S.idFiche); } catch (e) {}
  try { await assemblerTout2(); try { localStorage.removeItem('assemblage'); } catch (e) {} }
  catch (e) {
    console.error(e); journal('assembly: ' + (e.message || e)); await brouillonEnCours;
    try { localStorage.removeItem('assemblage'); } catch (x) {}
    S = null; $('#vue').hidden = true; $('#fiche').hidden = true; App.onglet('scan');
    $('#errCam').textContent = `Assembly failed (${e.message || e}). The scan is kept with its raw images: export it so it can be analysed.`;
    renderListe();
  }
}
async function assemblerTout2() {
  await brouillonEnCours;
  const faces = S.faces.filter(Boolean), res = [];
  const liberer = F => { for (const v of Object.values(F.vues)) v.canvas.width = v.canvas.height = 0; for (const c of [...(F.coins || []), ...(F.bords || []), ...(F.rasants || [])]) if (c) { c.canvas.width = c.canvas.height = 0; } for (const e of F.echecs || []) e.canvas.width = e.canvas.height = 0; };
  for (const F of faces) {
    $('#detail').textContent = `${F.nom === 'recto' || F.nom === 'face' ? 'Front' : 'Back'}…`; await new Promise(r => setTimeout(r, 20));
    await restaurer(F);
    { const c0 = F.vues.centre, flous = Object.keys(F.vues).filter(id => id !== 'centre' && c0 && F.vues[id].net < c0.net * 0.8);
      for (const id of flous) { F.vues[id].canvas.width = F.vues[id].canvas.height = 0; delete F.vues[id]; }
      if (flous.length) journal(`${F.nom}: ${flous.length} blurry circle views left out of the reflection fix`);
      if (c0) journal(`${F.nom}: overview sharpness ${Math.round(c0.net)}`); }
    const r = Assemblage.assemblerFace(F, { sortie: TYPES[type].sortie, zoomCoin: type === 'carte' ? Grading.zoomCoin : null });
    // colour balance from the reference sheet (white paper patch) on the card image
    if (F.feuille && F.feuille.ok && F.feuille.gains) { try { Mesure.appliquerGains(r.canvas, F.feuille.gains); } catch (e) { console.error(e); } }
    // bowed card: edges in the flat overview vs the low-angle views
    r.bombement = null; if (type === 'carte') try { r.bombement = Mesure.bombement({ canvas: F.vues.centre.canvas, quad: F.vues.centre.quad }, F.rasants || []); } catch (e) { console.error(e); }
    for (const z of r.coinsZoom) if (z) z.blob = await versBlob(z.canvas, 0.92);
    r.bordsZoom = (F.bords || []).map((b, k) => { if (!b) return null; try { return Grading.zoomBord(b, k); } catch (e) { console.error(e); return null; } });
    for (const z of r.bordsZoom) if (z) z.blob = await versBlob(z.canvas, 0.9);
    liberer(F); res.push(r);
  }
  /* An iPhone short of memory gives empty (black) images instead of an error: say so plainly. */
  S.noir = res.some(r => estNoir(r.canvas)); if (S.noir) journal('assembled image is black: phone short of memory');
  // pictures kept and shown: a light sharpening (unsharp mask) on a copy; the measures use the untouched image
  const nets = res.map(r => { try { return accentuer(r.canvas); } catch (e) { return r.canvas; } });
  const images = await Promise.all(nets.map(c => versBlob(c))), minis = await Promise.all(res.map(r => versBlob(mini(r.canvas), 0.8)));
  for (let i = 0; i < minis.length; i++) if (!minis[i] && images[i]) { minis[i] = await miniDe(images[i]); journal(`thumbnail ${i + 1} rebuilt`); }
  const surfaces = {}, coins = {}, bords = {};
  for (const [i, r] of res.entries()) {
    if (r.surface) surfaces[faces[i].nom] = await versBlob(r.surface, 0.85);
    for (const [j, z] of r.coinsZoom.entries()) if (z) coins[`coin-${faces[i].nom}-${j + 1}`] = z.blob;
    for (const [j, z] of r.bordsZoom.entries()) if (z) bords[`bord-${faces[i].nom}-${j + 1}`] = z.blob;
  }
  let centrage = null, notes = null, mesures = null; const annotes = {};
  if (type === 'carte') {
    const oN = { ratio: TYPES[type].ratio, format: (() => { const pc = S.categorie && PROFILS[profilDe(S.categorie)]; return pc && pc.format ? pc.format : null; })(), formatNom: S.categorie ? `${S.categorie} standard size` : null, journal }, nr = Noter.noter(res, faces, oN); nr.o = oN;
    centrage = nr.centrage; notes = nr.notes; mesures = nr.mesures; const defauts = nr.defauts;
    S.analyse = { res, faces, o: nr.o };
    for (const [i, r] of res.entries()) {
      const d = defauts.filter(x => x.face === i);
      try { annotes[faces[i].nom] = await versBlob(Mesure.annoter(nets[i] || r.canvas, d), 0.88); } catch (e) { console.error(e); }
    }
  }
  const capture = res.map((r, i) => ({ face: faces[i].nom, vues: r.vues, recalees: r.recalees, qualites: r.qualites, segments: faces[i].ticks, reflets_corriges: Math.round(r.corrige * 1000) / 10, taille: `${r.W}x${r.H}`, lampe: !!r.surface,
    surface: r.surfaceMesure || null, coins: r.coinsZoom.map(z => z ? { echelle: z.sigma, correlation: z.correlation } : null), bords: r.bordsZoom.map(z => z ? { ok: z.ok, entailles: z.entailles, usure: z.usure } : null),
    fusion: { coins: (faces[i].coins || []).map(c => c ? c.fusion || 1 : null), bords: (faces[i].bords || []).map(c => c ? c.fusion || 1 : null), rasants: (faces[i].rasants || []).map(c => c ? c.fusion || 1 : null) } }));
  const incomplet = faces.length < TYPES[type].faces.length;
  const brut = diagActif() || approfondi() || proActif() ? faces.flatMap(F => F.brut || []) : [];
  const diag = { ...S.diag, duree_s: Math.round((Date.now() - S.debut) / 1000), faces: faces.map(F => ({ nom: F.nom, quads: Object.fromEntries(Object.entries(F.vues).map(([id, v]) => [id, v.quad.map(p => p.map(Math.round))])),
    coins: (F.coins || []).map(c => c ? { pt: c.pt.map(Math.round), net: Math.round(c.net), note: +c.note.toFixed(2) } : null),
    bords: (F.bords || []).map(c => c ? { pt: c.pt.map(Math.round), net: Math.round(c.net), line: { a: +c.line.a.toFixed(4), b: +c.line.b.toFixed(1) } } : null),
    rasants: (F.rasants || []).map(c => c ? { quad: c.quad.map(p => p.map(Math.round)), tilt: c.tilt, dir: c.dir, net: Math.round(c.net) } : null), echecs: (F.echecs || []).map(e => e.raison) })) };
  S.resultat = { categorie: S.categorie || '', images, minis, surfaces, coins, bords, centrage, notes, faces: faces.map(f => f.nom), capture, incomplet, brut, diag, annotes, mesures, empreinte: faces[0] && faces[0].empreinte ? faces[0].empreinte.map(v => Math.round(v)) : null };
  window.__resultat = capture.concat([{ centrage, notes }]);
  S.assemble = true;
  try { await DB.put(enregistrement({})); } catch (e) { $('#errCam').textContent = 'Could not save on the phone: ' + (e.message || e); }
  afficherFiche();
  if (type === 'carte' && window.Lecture) lireCarte(res.map(r => r.canvas));
}
/* Scan level and, with the billing preview, whether the Deep or Pro result waits for payment (decided once per scan). */
const niveauScan = () => modeTest() ? 'pro' : proActif() ? 'pro' : approfondi() ? 'deep' : 'standard';
function paiementS() {
  if (S.paiement === undefined) S.paiement = window.Offre && type === 'carte' && (S.aNoter || 'carte') !== 'auto' && !(S.resultat && S.resultat.incomplet) ? Offre.statutNouveau(niveauScan(), modeTest()) : null;
  return S.paiement;
}
function enregistrement(champs) {
  const R2 = S.resultat;
  R2.minis = (R2.minis || []).map((m, i) => m || R2.images[i]); // a missing thumbnail falls back to the picture itself
  return { id: S.idFiche, type, cree: new Date(S.debut).toISOString(), faces: R2.faces, images: R2.images, mini: R2.minis, surfaces: R2.surfaces, coins: R2.coins, bords: R2.bords,
    notes: R2.notes, champs, lecture: R2.lecture || null, centrage: R2.centrage, capture: R2.capture, incomplet: R2.incomplet, brut: R2.brut, diag: R2.diag, version_app: APP_VERSION,
    annotes: R2.annotes || {}, mesures: R2.mesures || null, empreinte: R2.empreinte || null,
    a_noter: S.aNoter || 'carte', test: S.test || null, niveau_scan: niveauScan(), paiement: paiementS(), appareil: camInfo ? { ...camInfo, nettete_recto: S.netRecto ?? null, ecran: [screen.width, screen.height, devicePixelRatio] } : null, signature: S.aNoter && S.aNoter !== 'carte' ? { photos: (S.sig || []).map(x => ({ nom: x.nom, blob: x.blob, lampe: x.lampe, angle: x.angle })), note: null, authenticite: null, statut: 'coming soon' } : null };
}

/* Confidence of each sub-grade, from what could actually be measured, and the step to redo when it is low. */

/* ---------- Summary screen ---------- */
const LEGENDE = '<div class="legende"><span><i class="g"></i>Serious</span><span><i class="m"></i>Minor</span><span><i class="d"></i>Same place as on the other side: check</span></div>';
async function documentPdf(quoi, bouton) {
  const t = bouton.textContent; bouton.disabled = true; bouton.textContent = 'Making the PDF…'; const w = Rapport.fenetre();
  try {
    const s = await DB.get(S && S.idFiche); if (!s) throw new Error('scan not found');
    const champs = { joueur: $('#fJoueur').value.trim(), saison: $('#fSaison').value.trim(), numero: $('#fNumero').value.trim(), marque: $('#fMarque').value.trim(), insert: $('#fInsert').value.trim(), equipe: $('#fEquipe').value.trim(), serie: $('#fSerie').value.trim(), variante: $('#fVariante').value.trim(), tirage: $('#fTirage').value.trim() };
    const x = { champs: Object.values(champs).some(Boolean) ? champs : s.champs || {} };
    const b = await Rapport[quoi](s, x); await Rapport.montrer(b, Rapport.nomFichier(s, x, quoi === 'rapport' ? 'report' : 'certificate'), w);
  } catch (e) { console.error(e); if (w) try { w.close(); } catch (e2) {} bouton.textContent = 'Could not make the PDF'; setTimeout(() => { bouton.textContent = t; }, 3000); bouton.disabled = false; return; }
  bouton.disabled = false; bouton.textContent = t;
}
document.addEventListener('click', e => { const b = e.target.closest('#faces [data-doc]'); if (b) documentPdf(b.dataset.doc, b); });
const LIB = n => n == null ? '' : n >= 10 ? 'Pristine' : n >= 9.5 ? 'Gem Mint' : n >= 9 ? 'Mint' : n >= 8 ? 'NM-MT' : n >= 7 ? 'Near Mint' : n >= 6 ? 'EX-MT' : n >= 5 ? 'Excellent' : n >= 3 ? 'Very Good' : 'Good or lower';
const QUALIFS = { OC: 'OC: off-center (centering far below the rest)', 'PD?': 'PD?: possible print defect (print line), check by eye', SIZE: 'SIZE: smaller than the standard size, possible trim (graders refuse altered cards)', CREASE: 'Crease or tear: major defect, the overall grade is capped whatever the centering' };
function afficherFiche() {
  const R2 = S.resultat, N = R2.notes || {}, c = R2.centrage, M = R2.mesures || {};
  const u = b => URL.createObjectURL(b);
  const ann = R2.annotes || {};
  $('#faces').innerHTML = R2.images.map((b, i) => `<figure><img alt="${esc(R2.faces[i])}" src="${u(ann[R2.faces[i]] || b)}"><figcaption>${i ? 'Back' : 'Front'}${ann[R2.faces[i]] ? ' · defects circled' : ''}</figcaption></figure>`).join('')
    + (N.defauts && N.defauts.length ? LEGENDE : '')
    + `<div class="docs"><button type="button" class="prim" data-doc="rapport">Detailed report (PDF)</button><button type="button" data-doc="certificat">Certificate (PDF)</button><p class="small">The report explains each grade and shows every defect found, with close-ups and all the photos used.</p></div>`;
  const zc = Object.entries(R2.coins), zb = Object.entries(R2.bords);
  $('#coinsZoom').innerHTML = ''; if (0) $('#coinsZoom').innerHTML = (zc.length ? `<h3>Corners close up</h3><div class="coinsZoom">${zc.map(([n, b]) => `<figure><img alt="${esc(n)}" src="${u(b)}"><figcaption>${esc(n.replace('coin-recto-', 'front ').replace('coin-verso-', 'back '))}</figcaption></figure>`).join('')}</div>` : '')
    + (zb.length ? `<h3>Edges close up</h3><div class="bordsZoom">${zb.map(([n, b]) => `<figure><img alt="${esc(n)}" src="${u(b)}"><figcaption>${esc(n.replace('bord-recto-', 'front ').replace('bord-verso-', 'back ').replace(/ (\d)$/, (m, d) => ' ' + NOMS_BORDS[d - 1]))}</figcaption></figure>`).join('')}</div>` : '');
  if (c) {
    const t = x => x && !x.incomplet ? `${x.gd != null ? x.gd + '/' + (100 - x.gd) : 'not measurable'} left/right · ${x.hb != null ? x.hb + '/' + (100 - x.hb) : 'not measurable'} top/bottom${x.partiel ? ' (no printed border on one axis)' : ''}${x.bordureFine ? ' (thin border: less precise)' : ''}` : x && x.sansBordure ? 'not measurable (no printed border)' : 'not measured';
    const rs = N.raisons || {}, li = a => (a || []).map(s => `<li>${esc(s)}</li>`).join(''), C = N.confiance || {};
    const badge = k => C[k] ? `<span class="conf conf-${C[k]}">${C[k]} confidence</span>` : '';
    const ligne = (nom, v, txt, k) => `<div class="crit court"><div class="crit-n"><b>${fmt(v)}</b><span>${nom}</span></div><div class="crit-b"><i style="--v:${v == null ? 0 : v * 10}%"></i>${badge(k)}</div></div>`; // the explanations are in the PDF report
    const no = N.notre, ps = N.psa;
    const T = M.taille, tailleTxt = !T ? '' : T.verdict === 'standard' ? `Size ${T.largeur.toFixed(1)} × ${T.hauteur.toFixed(1)} mm: matches the ${esc(T.format)}.`
      : T.verdict === 'non-standard' ? `Size ${T.largeur.toFixed(1)} × ${T.hauteur.toFixed(1)} mm: not a common standard size (vintage or oddball card?).`
      : T.verdict === 'larger' ? `Size ${T.largeur.toFixed(1)} × ${T.hauteur.toFixed(1)} mm: a little larger than the ${esc(T.format)} (${T.format_mm.join(' × ')} mm). Check that the sheet was printed at 100 %.`
      : T.verdict === 'special' ? `Size ${T.largeur.toFixed(1)} × ${T.hauteur.toFixed(1)} mm (${esc(N.speciale || 'special card')}: not compared with a standard size).`
      : T.verdict === 'unreliable' ? `Size ${T.largeur.toFixed(1)} × ${T.hauteur.toFixed(1)} mm, not reliable: the outline measured may be the sleeve's.`
      : `Size ${T.largeur.toFixed(1)} × ${T.hauteur.toFixed(1)} mm: smaller than the ${esc(T.format)} (${T.format_mm.join(' × ')} mm) by ${[T.ecart_mm[0] < -0.3 ? `${Math.abs(T.ecart_mm[0]).toFixed(1)} mm in width` : null, T.ecart_mm[1] < -0.3 ? `${Math.abs(T.ecart_mm[1]).toFixed(1)} mm in height` : null].filter(Boolean).join(' and ')}: ${T.verdict === 'trimmed' ? 'the card may have been trimmed' : 'possibly trimmed, or a print tolerance'}. Check that the sheet was printed at 100 %.`;
    const alertes = [];
    if (M.etui_suspect) alertes.push('A sleeve or toploader edge was seen around the card: corners, edges and surface are less reliable.');
    if (N.speciale) alertes.push(`Special card: ${N.speciale}. Some measures are not graded automatically (marked “Not graded”): check them by eye. The grade is partial.`);
    if (T && T.verdict !== 'standard' && T.verdict !== 'special') alertes.push(tailleTxt);
    if (N.nonMesure) alertes.push(`Corners, edges and surface could not be graded: ${N.nonMesure} Scan again on the reference sheet or a plain background of a clearly different colour from the card border.`);
    if (M.fond && M.fond.some(f => f && f.faibles.length >= 3)) alertes.push('The background was close to the card border colour on part of the outline: measures there are left out.');
    if (C.refaire && C.refaire.length) alertes.push('For a more reliable result, scan again paying attention to: ' + C.refaire.join(' '));
    $('#sousNotes').innerHTML = `<h2>Condition report</h2>
      <div class="globale"><b id="gNote">—</b><span id="gLib"></span><small>Estimated grade on our scale${no && no.partiel ? ' (partial)' : ''}${no && no.qualifs.length ? ' · ' + no.qualifs.map(esc).join(' ') : ''}</small></div>
      <p class="equiv">PSA style ≈ <b>${ps ? ps.note + (ps.qualif ? ' ' + ps.qualif : '') : '—'}</b> · BGS style ≈ <b>${N.bgs != null ? fmt(N.bgs) : '—'}</b></p>
      ${no && no.qualifs.length ? `<ul class="small">${no.qualifs.map(q => `<li>${esc(QUALIFS[q] || q)}</li>`).join('')}</ul>` : ''}
      ${alertes.length ? `<div class="alerte">${alertes.map(a => `<p>${esc(a)}</p>`).join('')}</div>` : ''}
      ${ligne('Centering', N.centrage, li(rs.centrage) + `<li>Front: ${esc(t(c.recto))}</li><li>Back: ${esc(t(c.verso))}</li>`, 'centrage')}
      ${ligne('Corners', N.coins, li(rs.coins), 'coins')}
      ${ligne('Edges', N.bords, li(rs.bords), 'bords')}
      ${ligne('Surface', N.surface, li(rs.surface) + '<li>Surface reading is in beta. Creases and dents are not yet detected reliably: if the card has one, its real grade is much lower.</li>', 'surface')}
      ${T && (T.verdict === 'standard' || T.verdict === 'special') ? `<p class="small">${esc(tailleTxt)}</p>` : !T ? '<p class="small">Tip: print the reference sheet (home screen) and scan the card on it to measure its true size (trimmed cards) and correct the colours.</p>' : ''}
      <p class="small" id="repetition"></p>
      <p class="small avert">Indicative estimate made on your phone from photos, on our own scale aligned with PSA and BGS. It is not an official grade: only a grading company (PSA, BGS, SGC, CGC…) can grade a card after inspecting it in hand. Photos can hide defects (glare, sleeve, focus) or show false ones.</p>`;
    const f = no ? no.note : (N.globale ?? N.provisoire?.note ?? null); N.finale = f;
    $('#gNote').textContent = f == null ? '—' : String(f); $('#gLib').textContent = LIB(f);
    repetition(R2);
  } else $('#sousNotes').innerHTML = '';
  if (S.aNoter && S.aNoter !== 'carte') {
    const ph = (S.sig || []).map(x => `<figure><img alt="${esc(x.nom)}" src="${u(x.blob)}"><figcaption>${esc(x.nom.replace('signature-', '').replace('ensemble', 'whole card').replace('proche', 'close up').replace('lumiere', 'with light').replace('rasant', 'low angle').replace('uv', 'UV'))}</figcaption></figure>`).join('');
    const bloc = `<h2>Autograph</h2><div class="crit"><div class="crit-n"><b>—</b><span>Autograph</span></div><div><ul><li>Autograph grade: coming soon. The photos below are kept with this scan and will be graded when the autograph grade is ready.</li><li>Authenticity: can't tell yet.</li></ul></div></div>${ph ? `<div class="coinsZoom">${ph}</div>` : ''}`;
    if (S.aNoter === 'auto') $('#sousNotes').innerHTML = `<h2>Autograph scan</h2><p class="small">Autograph only: the card itself was not scanned in 360°, so it has no card grade.</p>` + bloc.replace('<h2>Autograph</h2>', '');
    else $('#sousNotes').insertAdjacentHTML('beforeend', bloc);
  }
  $('#form').reset(); delete $('#form').dataset.ref; if (R2.categorie) $('#fCat').value = R2.categorie; appliquerProfil(R2.categorie || $('#fCat').value); $('#refInfo').textContent = ''; $('#lectureInfo').textContent = ''; $('#lectureCands').innerHTML = ''; document.querySelectorAll('.suggere').forEach(e => e.classList.remove('suggere'));
  $('#ficheTitre').textContent = S.aNoter === 'auto' ? 'Autograph scanned' : (type === 'carte' ? 'Card scanned' : 'Slab scanned') + (R2.incomplet ? ' (partial)' : '');
  if (S.noir) { const p = document.createElement('p'); p.className = 'alerte'; p.textContent = 'The phone ran short of memory while putting the images together, so they came out black and the card could not be graded. The raw images are kept: export the scan (button on the Scan tab). Then close other apps and scan again.'; $('#faces').before(p); }
  $('#ficheInfo').textContent = 'Already saved on the phone' + (R2.brut.length ? `, with ${R2.brut.length} raw images (diagnostic mode)` : '') + '. Fill in the details if you wish.';
  const pay = paiementS(), bloque = !!(pay && pay.statut === 'attente');
  $('#fiche').classList.toggle('verrouFiche', bloque); $('#sousNotes').classList.toggle('verrou', bloque);
  if (bloque) $('#sousNotes').insertAdjacentHTML('afterbegin', Offre.bandeau({ paiement: pay }));
  $('#vue').hidden = true; $('#fiche').hidden = false; scrollTo(0, 0);
}
/* Repeatability: the same card scanned before (same look of the front) → both results side by side. */
async function repetition(R2) {
  if (!R2.empreinte) return;
  let L = []; try { L = await DB.tout(); } catch (e) { return; }
  const prec = L.filter(c => c.id !== S?.idFiche && c.empreinte && c.empreinte.length === R2.empreinte.length && c.notes)
    .map(c => ({ c, e: ecart(c.empreinte, R2.empreinte) })).filter(x => x.e < 12).sort((a, b) => b.c.cree.localeCompare(a.c.cree));
  if (!prec.length || !$('#repetition')) return;
  const n = x => x?.notre?.note ?? x?.finale ?? x?.globale ?? '—', N = R2.notes;
  $('#repetition').innerHTML = `Probably the same card as ${prec.length} earlier scan${prec.length > 1 ? 's' : ''}: ` + prec.slice(0, 3).map(({ c }) => `${esc(new Date(c.cree).toLocaleDateString())} → <b>${esc(n(c.notes))}</b> (corners ${esc(fmt(c.notes.coins))}, edges ${esc(fmt(c.notes.bords))}, surface ${esc(fmt(c.notes.surface))})`).join(' · ')
    + `. Now <b>${esc(n(N))}</b>. A difference of more than half a point means the scan conditions matter: compare the photos.`;
}

/* ---------- Reading the card: suggestions to check ---------- */
/* Re-grade with a special card stock (die-cut, clear, metal): from the card list or chosen by hand. The form is kept as filled in. */
async function renoter(sp, source) {
  if (!S || !S.analyse || !S.resultat) return;
  const A = S.analyse, cle = JSON.stringify(sp || []);
  if (S.resultat.speciale_cle === cle) return;
  const nr = Noter.noter(A.res, A.faces, { ...A.o, speciale: sp || [] });
  Object.assign(S.resultat, { notes: nr.notes, mesures: nr.mesures, centrage: nr.centrage, speciale_cle: cle, speciale_source: sp && sp.length ? source : null });
  for (const [i, r] of A.res.entries()) { try { S.resultat.annotes[A.faces[i].nom] = await versBlob(Mesure.annoter(r.canvas, nr.defauts.filter(x => x.face === i)), 0.88); } catch (e) { console.error(e); } }
  const champs = [...document.querySelectorAll('#form input, #form select, #form textarea')].map(e => [e, e.value, e.classList.contains('suggere')]);
  const info = [$('#lectureInfo').textContent, $('#lectureCands').innerHTML];
  afficherFiche();
  for (const [e, v, sg] of champs) { e.value = v; if (sg) e.classList.add('suggere'); }
  appliquerProfil($('#fCat').value); $('#lectureInfo').textContent = info[0]; $('#lectureCands').innerHTML = info[1];
  try { await DB.put(enregistrement({})); } catch (e) { console.error(e); }
}
async function lireCarte(canvases) {
  if (S && S.exemplaire) { try { await App.preremplir(S.exemplaire); } catch (e) { console.error(e); } }
  const S0 = S, info = $('#lectureInfo'), cands = $('#lectureCands');
  info.textContent = 'Reading the card… (name, number, year, set)'; cands.innerHTML = '';
  let r = null;
  try { r = await Lecture.lire(canvases, Assemblage.MARGE, CAT, { categorie: S0.categorie || null, joueurs: App.nomsJoueurs ? App.nomsJoueurs() : null }); } catch (e) { console.error(e); info.textContent = 'Could not read the card automatically: please fill in.'; return; }
  if (S !== S0 || !S || !S.resultat) return; // the user already left this card
  // the picture: compared with the reference cards loaded on this phone (fingerprints only)
  let vis = [];
  try { if (window.Vision && Object.keys(Vision.charges()).length) vis = Vision.chercher(canvases[0], Assemblage.MARGE, S0.categorie || r.categorie, 5); } catch (e) { console.error(e); }
  if (vis.length) {
    r.vision = vis; const v = vis[0], sur = v.distance < 0.72 && (v.ecart || 0) >= 0.12, catV = { pokemon: 'Pokémon', magic: 'Magic: The Gathering', yugioh: 'Yu-Gi-Oh!' }[v.source];
    const nn = x => String(x || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
    // the text already says sports card (team, maker, copyright on the back): a game-card picture match is a false lead
    const sport = r.categorie && !/pok|magic|yu-gi|lorcana|dragon|seiya|disney/i.test(r.categorie);
    if (sport) { vis = []; r.vision = []; }
    else if (sur) {
      if (!S0.categorie) r.categorie = catV;
      const memeNom = r.nom && (nn(r.nom) === nn(v.nom) || nn(v.nom).startsWith(nn(r.nom)));
      // the picture is more reliable than the text read on a damaged or foreign-language card
      if (!memeNom) { r.nom = v.nom; r.numero = null; r.total = null; r.serie = null; r.annee = null; }
      if (!r.numero && v.numero) { r.numero = String(v.numero).replace(/^0+(?=\d)/, ''); r.total = v.total || null; }
      if (!r.serie && v.serie) r.serie = v.serie;
      if (!r.annee && v.annee) r.annee = v.annee;
      r.confiance = { ...(r.confiance || {}), image: 'high' };
    }
  }
  S.resultat.lecture = r;
  if (r.carteId) { const carte = (CAT.cartes || []).find(x => x.id === r.carteId), sp = Noter.speciale(carte); if (sp && !$('#fStock').value) { $('#fStock').value = sp[0]; await renoter(sp, 'card list: ' + r.carteId); } }
  const mettre = (id, v) => { const el = $(id); if (v == null || v === '' || el.value.trim()) return false; if (el.tagName === 'SELECT') { const o = [...el.options].find(o => o.value === v || o.text === v); if (!o) return false; el.value = o.value; } else el.value = v; el.classList.add('suggere'); el.addEventListener('input', () => el.classList.remove('suggere'), { once: true }); return true; };
  let n = 0;
  if (r.categorie && !S0.categorie) { $('#fCat').value = r.categorie; $('#fCat').classList.add('suggere'); appliquerProfil(r.categorie); n++; }
  n += mettre('#fJoueur', r.nom) ? 1 : 0;
  n += mettre('#fNumero', r.numero && r.total ? `${r.numero}/${r.total}` : r.numero) ? 1 : 0;
  n += mettre('#fSaison', r.saison || (r.annee ? String(r.annee) : null)) ? 1 : 0;
  n += mettre('#fMarque', r.marque && r.serie && r.serie.toLowerCase().startsWith(String(r.marque).toLowerCase()) ? r.marque : r.marque) ? 1 : 0;
  n += mettre('#fSerie', r.serie && r.marque ? r.serie.replace(new RegExp('^' + String(r.marque).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*', 'i'), '') || null : r.serie) ? 1 : 0;
  if (r.equipe) n += mettre('#fEquipe', r.equipe) ? 1 : 0;
  if (App.suggererLigue) n += App.suggererLigue('#fCat', '#fLigue', '#fLigueBloc', $('#fSerie').value, r.texte) ? 1 : 0;
  info.textContent = n ? 'Suggested from the card (orange): please check before saving.' : 'Nothing could be read with confidence: please fill in.';
  if (vis.length) {
    const desc = v => `${esc(v.nom)}${v.serie ? ' · ' + esc(v.serie) : ''}${v.numero ? ' ' + esc(v.numero) + (v.total ? '/' + esc(v.total) : '') : ''}${v.annee ? ' (' + v.annee + ')' : ''}`;
    cands.innerHTML = '<span class="small">Closest pictures among the reference cards:</span><br>' + vis.slice(0, 4).map((v, i) => `<button type="button" data-v="${i}">${desc(v)}</button>`).join('') + '<br>';
  }
  if (r.candidats && r.candidats.length > 1) {
    cands.innerHTML += '<span class="small">Other possible matches:</span><br>' + r.candidats.slice(1, 7).map((c, i) => `<button type="button" data-c="${i + 1}">${esc(c.affichage)} · ${esc(c.set)} ${esc(c.numero)}/${esc(c.total)} (${c.annee})</button>`).join('');
  }
  cands.onclick = e => {
    const bv = e.target.closest('[data-v]'); if (bv) { const v = vis[+bv.dataset.v]; $('#fJoueur').value = v.nom; $('#fSerie').value = v.serie || ''; $('#fNumero').value = v.numero ? (v.total ? `${String(v.numero).replace(/^0+(?=\d)/, '')}/${v.total}` : v.numero) : ''; $('#fSaison').value = v.annee ? String(v.annee) : ''; return; }
    const b = e.target.closest('[data-c]'); if (!b) return; const c = r.candidats[+b.dataset.c]; $('#fJoueur').value = c.affichage; $('#fSerie').value = c.set; $('#fNumero').value = `${c.numero}/${c.total}`; $('#fSaison').value = String(c.annee); };
}
$('#fJoueur').addEventListener('input', () => {
  const j = joueurParNom[$('#fJoueur').value.trim().toLowerCase()];
  $('#refInfo').innerHTML = j ? `Rookie reference: <b>${esc(j.carte_ref_texte)}</b> <button type="button" id="btnRef" style="min-height:32px;padding:2px 10px">Use it</button>` : '';
});
$('#refInfo').addEventListener('click', e => {
  if (e.target.id !== 'btnRef') return;
  const j = joueurParNom[$('#fJoueur').value.trim().toLowerCase()], m = /^(\d{4}(?:-\d{2})?)\s+(.+?)\s+#\s?([\w-]+)/.exec(j?.carte_ref_texte || '');
  if (m) { $('#fSaison').value = m[1]; $('#fSerie').value = m[2]; $('#fNumero').value = m[3]; }
});
$('#form').addEventListener('submit', async ev => {
  ev.preventDefault();
  const v = id => $(id).value.trim();
  const off = [v('#fOrg'), v('#fNote'), v('#fCert') && 'cert ' + v('#fCert')].filter(Boolean).join(' ');
  const champs = { ref: $('#form').dataset.ref || '', possede: v('#fStatut') !== 'Watchlist (not mine)', categorie: v('#fCat'), ligue: $('#fLigueBloc').hidden ? '' : v('#fLigue'), joueur: v('#fJoueur'), saison: v('#fSaison'), marque: v('#fMarque'), serie: v('#fSerie'), insert: v('#fInsert'), equipe: v('#fEquipe'), langue: $('#bLangue').hidden ? '' : v('#fLangue'), numero: v('#fNumero'), variante: v('#fVariante'), stock: v('#fStock'), tirage: v('#fTirage'), statut: v('#fStatut'), prix: v('#fPrix'), lieu: v('#fLieu'), notes: v('#fNotes'),
    suggestions_gardees: [...document.querySelectorAll('#form .suggere')].map(e => e.id), officiel: v('#fNote') ? off : '', officiel_organisme: v('#fNote') ? v('#fOrg') : '', officiel_note: v('#fNote'), officiel_certificat: v('#fCert') };
  let rec = null; try { rec = enregistrement(champs); await DB.put(rec); } catch (e) { $('#errCam').textContent = 'Could not save on the phone: ' + (e.message || e); }
  const ex = S.exemplaire; S = null; $('#fiche').hidden = true; renderListe();
  if (rec) await App.scanEnregistre(rec, ex); else App.onglet('scan');
});
$('#btnJeter').onclick = async () => {
  const b = $('#btnJeter'); if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Confirm: delete this scan'; return; }
  b.dataset.ok = ''; b.textContent = 'Delete this scan';
  if (S && S.idFiche) { try { await DB.suppr(S.idFiche); } catch (e) {} }
  S = null; $('#fiche').hidden = true; App.aCertifier = null; App.onglet('scan'); renderListe();
};
try { if (localStorage.getItem('assemblage')) { localStorage.removeItem('assemblage'); $('#errCam').textContent = 'The last assembly did not finish (phone memory?). The scan is kept with its raw images in the list: export it for analysis.'; } } catch (e) {}
$('#diag').checked = diagActif();
$('#fStock').onchange = () => { const v = $('#fStock').value; renoter(v ? [v] : [], 'chosen by hand'); };
$('#diag').onchange = () => { try { localStorage.setItem('diag', $('#diag').checked ? '1' : '0'); } catch (e) {} };
function majModeTest() {
  const t = modeTest(); $('#modeTest').checked = t; $('#diag').checked = diagActif(); $('#diag').disabled = t;
  $('#connusBloc').hidden = !t; if (window.UI && UI.majProfondeur) UI.majProfondeur();
}
$('#modeTest').onchange = () => { try { localStorage.setItem('modeTest', $('#modeTest').checked ? '1' : '0'); } catch (e) {} majModeTest(); };
$('#guides').checked = guidesActifs();
$('#guides').onchange = () => { try { localStorage.setItem('guides', $('#guides').checked ? '1' : '0'); } catch (e) {} };
majModeTest();
$('#approfondi').checked = approfondi();
$('#scanPro').checked = proActif();
$('#scanPro').onchange = () => { try { localStorage.setItem('scanPro', $('#scanPro').checked ? '1' : '0'); } catch (e) {} };
$('#approfondi').onchange = () => { try { localStorage.setItem('approfondi', $('#approfondi').checked ? '1' : '0'); } catch (e) {} };
addEventListener('pagehide', fermerCamera);

window.Capture = { renderListe, exporter, esc, TYPES, cat: () => CAT, joueurs: () => joueurParNom, version: APP_VERSION, profilDe, PROFILS, TCG };
renderListe();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) { navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => { document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); }); }).catch(() => {}); let rechargee = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (rechargee || !navigator.serviceWorker.controller) return; rechargee = true; const sur = ['accueil','biblio','catalogue','market','learn','games','compte'].some(i => { const e = document.getElementById(i); return e && !e.hidden; }); if (sur && !document.querySelector('video[srcObject], .modal:not([hidden])')) location.reload(); }); }
}

/* reference sheet: shown inside the app with a way back (a PDF opened from the installed app has no back button on iPhone) */
(() => {
  const vue = document.getElementById('feuilleVue'); if (!vue) return;
  document.addEventListener('click', e => { if (!e.target.closest('.lienFeuille')) return; e.preventDefault(); vue.hidden = false; });
  document.getElementById('feuilleFermer').addEventListener('click', () => { vue.hidden = true; });
  const partager = async (src, nom) => {
    try {
      const b = await fetch(src).then(r => r.blob()), f = new File([b], nom, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: 'Reference sheet' }); return; }
      const u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = nom; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    } catch (e) { if (e && e.name !== 'AbortError') console.error(e); }
  };
  document.getElementById('feuillePartager').addEventListener('click', () => partager('feuille-reference-a4.pdf', 'reference-sheet-A4-fold.pdf'));
  document.getElementById('feuilleA5').addEventListener('click', () => partager('feuille-reference.pdf', 'reference-sheet-A5.pdf'));
})();
