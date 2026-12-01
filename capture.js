/* Capture de cartes, version « scan de visage » : cadre, cercle, retournement, assemblage sans reflets,
   fiche rapide, lot hors ligne exporté en .zip. Aucune vidéo n'est enregistrée ni envoyée. */
{
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TYPES = {
  carte: { nom: 'Carte', ratio: 0.714, faces: ['recto', 'verso'], sortie: [1400, 1960] },
  boitier: { nom: 'Boîtier PSA', ratio: 0.617, faces: ['face', 'dos'], sortie: [1400, 2270] }
};
const R = { taille: 720, periode: 120, stab: 0.012, stabCercle: 0.03, netMin: 22, plat: 0.018, tickMin: 0.022, tickMax: 0.13, ticks: 16, secteurs: 8, finTicks: 13, platRequis: 4, coinPlats: 3 };
const NOMS_COINS = ['en haut à gauche', 'en haut à droite', 'en bas à droite', 'en bas à gauche'];
const SX = [1, -1, -1, 1], SY = [1, 1, -1, -1]; // côté de la carte vu depuis chaque coin
const diagActif = () => { try { return localStorage.getItem('diag') !== '0'; } catch (e) { return true; } };
let type = 'carte', flux = null, piste = null, boucle = null, enCours = false, lampeDispo = false, lampe = false;
let S = null; // scan en cours

/* ---------- Stockage local (IndexedDB) ---------- */
const DB = {
  db: null,
  async ouvrir() { if (this.db) return this.db; this.db = await new Promise((ok, ko) => { const r = indexedDB.open('capture-cartes', 1); r.onupgradeneeded = () => r.result.createObjectStore('cartes', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }); return this.db; },
  async tx(mode, fn) { const db = await this.ouvrir(); return new Promise((ok, ko) => { const t = db.transaction('cartes', mode), r = fn(t.objectStore('cartes')); t.oncomplete = () => ok(r && r.result); t.onerror = () => ko(t.error); }); },
  put(o) { return this.tx('readwrite', s => s.put(o)); }, tout() { return this.tx('readonly', s => s.getAll()); },
  suppr(id) { return this.tx('readwrite', s => s.delete(id)); }, vider() { return this.tx('readwrite', s => s.clear()); }
};

/* ---------- Catalogue (hors ligne) ---------- */
let CAT = { joueurs: [], series: [] }, joueurParNom = {};
fetch('catalogue.json').then(r => r.json()).then(c => {
  CAT = c; joueurParNom = Object.fromEntries(c.joueurs.map(j => [j.nom.toLowerCase(), j]));
  $('#dlJoueurs').innerHTML = c.joueurs.map(j => `<option value="${esc(j.nom)}">`).join('');
  $('#dlSeries').innerHTML = [...new Set(c.series.map(s => s.nom))].sort().map(n => `<option value="${esc(n)}">`).join('');
}).catch(() => {});

/* ---------- Accueil et lot ---------- */
const reseau = () => { $('#reseau').innerHTML = navigator.onLine ? '<span class="ok">en ligne</span>' : '<span class="wait">hors ligne : tout fonctionne</span>'; };
addEventListener('online', reseau); addEventListener('offline', reseau); reseau();
document.querySelectorAll('#choixType [data-type]').forEach(b => b.onclick = () => { type = b.dataset.type; document.querySelectorAll('#choixType [data-type]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
const urls = [];
async function renderListe() {
  urls.splice(0).forEach(u => URL.revokeObjectURL(u));
  let L = []; try { L = (await DB.tout()).sort((a, b) => b.cree.localeCompare(a.cree)); } catch (e) { $('#errCam').textContent = 'Stockage du téléphone indisponible (navigation privée ?).'; }
  const nouv = L.filter(c => !c.exporte).length;
  $('#nbLot').textContent = L.length; $('#nbNouv').textContent = L.length ? `${nouv} à transférer` : ''; $('#btnExport').disabled = !nouv; $('#btnExportTout').disabled = !L.length;
  const u = b => { if (!b) return ''; const x = URL.createObjectURL(b); urls.push(x); return x; };
  $('#liste').innerHTML = L.length ? L.map(c => `<div class="item"><img alt="${esc(c.faces[0])}" src="${u(c.mini[0])}">${c.mini[1] ? `<img alt="${esc(c.faces[1])}" src="${u(c.mini[1])}">` : '<span></span>'}<div><b>${esc(c.champs.joueur || 'Carte non identifiée')}</b><span class="small">${c.brouillon ? '<span class="wait">non assemblé · images brutes gardées</span> · ' : c.incomplet ? '<span class="wait">scan partiel</span> · ' : ''}${esc([c.champs.saison, c.champs.serie, c.champs.numero && '#' + c.champs.numero].filter(Boolean).join(' '))}<br>${esc([c.champs.categorie, c.notes && (c.notes.globale ?? c.notes.provisoire?.note) != null ? 'note estimée ' + String(c.notes.globale ?? c.notes.provisoire.note + '*').replace('.', ',') : null, c.champs.prix, c.champs.statut].filter(Boolean).join(' · '))}${c.exporte ? ' · <span class="ok">transférée</span>' : ''}</span></div><button type="button" data-suppr="${esc(c.id)}" style="min-height:38px;padding:4px 10px">Retirer</button></div>`).join('')
    : '<p class="small">Aucune carte scannée pour l\'instant.</p>';
}
$('#liste').addEventListener('click', async e => {
  const b = e.target.closest('[data-suppr]'); if (!b) return;
  if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Confirmer'; return; }
  await DB.suppr(b.dataset.suppr); renderListe();
});
async function exporter(tout) {
  const L = (await DB.tout()).filter(c => tout || !c.exporte); if (!L.length) return;
  const fichiers = [], cartes = [];
  for (const c of L) {
    const f = {};
    for (const [i, nom] of c.faces.entries()) { const chemin = `cartes/${c.id}/${nom}.jpg`; fichiers.push({ nom: chemin, donnees: c.images[i] }); f[nom] = chemin; }
    for (const [nom, b] of Object.entries(c.surfaces || {})) { const chemin = `cartes/${c.id}/surface-${nom}.jpg`; fichiers.push({ nom: chemin, donnees: b }); f['surface-' + nom] = chemin; }
    for (const [nom, b] of Object.entries(c.coins || {})) { const chemin = `cartes/${c.id}/${nom}.jpg`; fichiers.push({ nom: chemin, donnees: b }); f[nom] = chemin; }
    const brut = [];
    for (const x of c.brut || []) { const chemin = `cartes/${c.id}/brut/${x.nom}`; fichiers.push({ nom: chemin, donnees: x.blob }); brut.push(chemin); }
    if (c.brouillon) { cartes.push({ id: c.id, type: c.type, cree: c.cree, faces: [], fichiers: {}, champs: {}, brouillon: true, diagnostic: c.diag || null, brut }); continue; }
    cartes.push({ id: c.id, type: c.type, cree: c.cree, faces: c.faces, fichiers: f, champs: c.champs, centrage: c.centrage, notes: c.notes, capture: c.capture, incomplet: !!c.incomplet, diagnostic: c.diag || null, brut });
  }
  fichiers.unshift({ nom: 'manifest.json', donnees: JSON.stringify({ format: 'capture-cartes', version: 2, exporte: new Date().toISOString(), cartes }, null, 1) });
  const zip = await Zip.creer(fichiers), nom = `lot-cartes-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.zip`;
  const file = new File([zip], nom, { type: 'application/zip' });
  let partage = false;
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: nom }); partage = true; } } catch (e) { if (e && e.name === 'AbortError') return; }
  if (!partage) { const a = document.createElement('a'); a.href = URL.createObjectURL(zip); a.download = nom; document.body.appendChild(a); a.click(); a.remove(); }
  const quand = new Date().toISOString(); for (const c of L) { c.exporte = quand; await DB.put(c); } // les cartes restent dans le téléphone
  renderListe();
}
$('#btnExport').onclick = () => exporter(false); $('#btnExportTout').onclick = () => exporter(true);

/* ---------- Caméra ---------- */
async function ouvrirCamera() {
  $('#errCam').textContent = '';
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $('#errCam').textContent = 'Ce navigateur ne donne pas accès à la caméra. Ouvrez l\'appli dans Safari, à son adresse https.'; return false; }
  try { flux = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } }); }
  catch (e) { $('#errCam').textContent = e && e.name === 'NotAllowedError' ? 'Accès à la caméra refusé : autorisez-le dans Réglages → Safari → Caméra, puis réessayez.' : 'Caméra indisponible : ' + (e.message || e.name); return false; }
  piste = flux.getVideoTracks()[0];
  try { const cap = piste.getCapabilities ? piste.getCapabilities() : {}; lampeDispo = !!cap.torch; } catch (e) { lampeDispo = false; }
  $('#btnLampe').hidden = !lampeDispo; lampe = false; majLampe();
  const v = $('#video'); v.srcObject = flux; await v.play().catch(() => {});
  return true;
}
async function regleLampe(on) { if (!lampeDispo) return; try { await piste.applyConstraints({ advanced: [{ torch: on }] }); lampe = on; } catch (e) { lampe = false; } majLampe(); }
function majLampe() { $('#btnLampe').textContent = lampe ? 'Lampe : allumée' : 'Lampe'; $('#btnLampe').style.borderColor = lampe ? 'var(--wait)' : ''; }
$('#btnLampe').onclick = () => regleLampe(!lampe);
function fermerCamera() { clearInterval(boucle); boucle = null; if (flux) flux.getTracks().forEach(t => t.stop()); flux = null; piste = null; }

/* ---------- Déroulé du scan : vue d'ensemble à plat → 4 coins de près → un cercle avec la lampe → retourner ---------- */
function nouvelleFace(i) {
  Object.assign(S, { face: i, phase: 'cadre', plats: 0, vues: {}, ticks: new Set(), hist: [], echecs: 0, coinIdx: 0, coinPlats: 0, coinPrev: null, coinVues: [], lampeCercle: false, echecsGardes: [] });
  $('#titre').textContent = `${TYPES[type].nom} · ${TYPES[type].faces[i]}`; $('#btnTerminer').disabled = true; $('#btnTerminer').textContent = 'Terminer cette face';
}
$('#btnScan').onclick = async () => {
  if (!(await ouvrirCamera())) return;
  const v = $('#video');
  S = { faces: [], empreinte: null, debut: Date.now(), idFiche: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), diag: { video: null, appareil: navigator.userAgent, lampe: lampeDispo, journal: [] } };
  nouvelleFace(0);
  $('#accueil').hidden = true; $('#fiche').hidden = true; $('#vue').hidden = false;
  clearInterval(boucle); boucle = setInterval(analyser, R.periode);
};
const journal = m => { if (S && S.diag) { S.diag.journal.push(`${((Date.now() - S.debut) / 1000).toFixed(1)} s · ${m}`); if (S.diag.journal.length > 200) S.diag.journal.shift(); } };
/* « Arrêter » : garde tout ce qui a déjà été capturé. */
$('#btnFermer').onclick = () => {
  const aDeja = S && (S.faces.some(Boolean) || (S.vues && S.vues.centre));
  if (!aDeja) { fermerCamera(); S = null; $('#vue').hidden = true; $('#accueil').hidden = false; renderListe(); return; }
  journal('arrêt demandé');
  regleLampe(false);
  if (S.phase !== 'retourner' && S.vues.centre && !S.faces[S.face]) { stockerFace(); sauverBrouillon(); }
  $('#retourne').hidden = true; clearInterval(boucle); boucle = null; setTimeout(assemblerTout, 30);
};
$('#btnTerminer').onclick = () => { if (S.phase === 'coins') return passerCoin(); finFace(); };

/* ---------- Mesures sur une image ---------- */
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
/* Direction d'où le téléphone regarde la carte, en coordonnées d'écran :
   un bord qui paraît plus grand est plus proche du téléphone. */
function direction(q) {
  const L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const hg = L(q[0], q[3]), hd = L(q[1], q[2]), lh = L(q[0], q[1]), lb = L(q[3], q[2]);
  const dx = -(hg - hd) / (hg + hd), dy = -(lh - lb) / (lh + lb);
  return { dx, dy, m: Math.hypot(dx, dy), a: Math.atan2(dy, dx) };
}
function empreinte(c, q) { // petite image redressée, pour reconnaître le retournement
  const r = Etat.redresser(c, q, false, { largeur: 32, hauteur: 45, source: c }), d = r.getContext('2d').getImageData(0, 0, 32, 45).data, g = [];
  for (let i = 0; i < d.length; i += 4) g.push((d[i] + d[i + 1] + d[i + 2]) / 3); return g;
}
const ecart = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
function copieVideo(maxCote) {
  const v = $('#video'), k = maxCote ? Math.min(1, maxCote / Math.max(v.videoWidth, v.videoHeight)) : 1, c = document.createElement('canvas');
  c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); return c;
}

/* ---------- Viseur : cadre cible (taille idéale de la carte), incliné pendant le cercle ---------- */
function cadreCible(r) {
  const ratio = TYPES[type].ratio, h = Math.min(r.height * 0.68, r.width * 0.72 / ratio), w = h * ratio; // carte ≈ 72 % de la largeur : environ 18–22 cm
  return { cx: r.width / 2, cy: r.height / 2, w, h };
}
/* Les quatre coins du cadre, vu depuis un téléphone incliné de th radians dans la direction a (0 = cadre droit). */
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
/* Taille et position de la carte par rapport au cadre blanc (1 = parfait). */
function placement(q) {
  const { r, P } = projection(), g = cadreCible(r), pts = q.map(P), L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const haut = (L(pts[0], pts[3]) + L(pts[1], pts[2])) / 2, larg = (L(pts[0], pts[1]) + L(pts[3], pts[2])) / 2;
  const cx = pts.reduce((a, p) => a + p[0], 0) / 4, cy = pts.reduce((a, p) => a + p[1], 0) / 4;
  return { taille: Math.max(haut, larg) / g.h, decal: Math.hypot(cx - g.cx, cy - g.cy) / g.h };
}
function attendu() { // le cadre, en coordonnées de l'image analysée : la carte est cherchée là
  const { r, s, Q } = projection(), g = cadreCible(r), c = Q([g.cx, g.cy]);
  return { cx: c[0], cy: c[1], h: g.h / s };
}
const cibleCoin = (r, i) => [r.width * [0.3, 0.7, 0.7, 0.3][i], r.height * [0.33, 0.33, 0.67, 0.67][i]];

/* ---------- Boucle d'analyse ---------- */
function analyser() {
  if (enCours || !S) return; enCours = true;
  try {
    const v = $('#video'); if (!v.videoWidth) return;
    if (!S.diag.video) S.diag.video = `${v.videoWidth}x${v.videoHeight}`;
    const k = Math.min(1, R.taille / Math.max(v.videoWidth, v.videoHeight));
    petit.width = Math.round(v.videoWidth * k); petit.height = Math.round(v.videoHeight * k);
    petit.getContext('2d', { willReadFrequently: true }).drawImage(v, 0, 0, petit.width, petit.height);
    const E = { q: null, ok: false, msg: '', detail: '' };
    if (S.phase === 'coins') { analyserCoin(E, k); S.dernier = E; dessiner(E); return; }
    const det = Etat.detecter(petit, { ratio: TYPES[type].ratio, tolerance: 0.035, taille: R.taille, attendu: attendu() });
    if (S.phase === 'retourner') { retournement(det); dessiner(E); return; }
    if (!det.formatOk || det.confiance < 0.45) {
      S.echecs++; S.plats = 0;
      if (diagActif() && [25, 75, 150].includes(S.echecs) && S.echecsGardes.length < 3) { S.echecsGardes.push({ phase: S.phase, canvas: copieVideo(1600), raison: det.raison || '' }); journal(`détection impossible (${S.phase}) : ${det.raison || ''}`); }
      E.msg = S.echecs > 25 ? 'Je ne trouve pas les bords de la carte' : 'Placez la carte dans le cadre';
      E.detail = S.echecs > 25 ? 'Carte entière dans le cadre blanc, sur un fond uni, sans objet autour.' : 'Toute la carte visible, avec un peu de fond autour.';
    } else {
      S.echecs = 0; E.q = det.quad;
      S.hist.push(det.quad); if (S.hist.length > 3) S.hist.shift();
      const diag = Math.hypot(petit.width, petit.height), prev = S.hist[S.hist.length - 2];
      const bouge = prev ? Math.max(...det.quad.map((p, i) => Math.hypot(p[0] - prev[i][0], p[1] - prev[i][1]))) / diag : 1;
      const net = nettete(petit, det.quad), refl = reflets(petit, det.quad), dir = direction(det.quad);
      Object.assign(E, { dir, refl });
      const cercle = S.phase === 'cercle', pl = placement(det.quad);
      E.place = pl;
      if (det.touche || pl.taille > (cercle ? 1.25 : 1.12)) { E.msg = 'Reculez un peu'; E.detail = 'La carte doit tenir dans le cadre blanc.'; S.plats = 0; }
      else if (pl.taille < (cercle ? 0.72 : 0.82)) { E.msg = 'Rapprochez-vous'; E.detail = 'Faites remplir le cadre blanc par la carte.'; S.plats = 0; }
      else if (pl.decal > (cercle ? 0.24 : 0.12)) { E.msg = 'Centrez la carte dans le cadre'; E.detail = 'Déplacez le téléphone sans l\'incliner.'; S.plats = 0; }
      else if (bouge > (cercle ? R.stabCercle : R.stab)) { E.msg = cercle ? 'Plus lentement' : 'Ne bougez plus'; E.detail = cercle ? 'Le cercle se fait doucement, en 5 à 10 secondes.' : 'Tenez le téléphone immobile un instant.'; S.plats = 0; }
      else if (net < R.netMin) { E.msg = 'Mise au point…'; E.detail = 'Si l\'image reste floue, éloignez un peu le téléphone.'; }
      else if (S.phase === 'cadre') {
        if (dir.m > R.plat) { E.msg = 'Tenez le téléphone bien à plat'; E.detail = 'Juste au-dessus de la carte, parallèle à elle.'; S.plats = 0; }
        else { E.ok = true; S.plats++; E.msg = 'Parfait, ne bougez plus'; E.detail = '';
          garder(S.vues, 'centre', det.quad, net, refl, k);
          if (S.plats >= R.platRequis) finCadre(det.quad); }
      } else {
        E.ok = true;
        const t = ((Math.round(((dir.a + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * R.ticks)) % R.ticks);
        if (dir.m >= R.tickMin && dir.m <= R.tickMax) {
          S.ticks.add(t);
          garder(S.vues, 's' + Math.floor(t / (R.ticks / R.secteurs)), det.quad, net, refl, k);
        }
        if (dir.m > R.tickMax) { E.msg = 'Un peu moins incliné'; E.detail = 'Quelques degrés suffisent.'; }
        else { E.msg = 'Inclinez comme le cadre, en tournant'; E.detail = `${S.ticks.size} / ${R.finTicks}${S.lampeCercle ? ' · la lampe révèle rayures, holo et parallèles' : ' · suivez la flèche'}`; }
        $('#btnTerminer').disabled = S.ticks.size < 5;
        if (S.ticks.size >= R.finTicks) finFace();
      }
    }
    S.dernier = E; dessiner(E);
  } catch (e) { console.error(e); journal('erreur : ' + (e.message || e)); } finally { enCours = false; }
}
function garder(vues, cle, q, net, refl, k) {
  const score = net * (1 - Math.min(0.9, refl * 20)), ex = vues[cle];
  if (ex && ex.score >= score) return;
  // mémoire limitée sur iPhone : seule la vue d'ensemble est gardée en pleine résolution
  const v = $('#video'), c = ex ? ex.canvas : document.createElement('canvas'), r = cle === 'centre' ? 1 : Math.min(1, 1800 / Math.max(v.videoWidth, v.videoHeight));
  c.width = Math.round(v.videoWidth * r); c.height = Math.round(v.videoHeight * r); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  vues[cle] = { canvas: c, quad: q.map(([x, y]) => [x / k * r, y / k * r]), score, refl, net, lampe: lampe };
}

/* ---------- Coins de près ---------- */
function finCadre(q) {
  S.empreinteFace = empreinte(petit, q);
  journal(`vue d'ensemble prise (${TYPES[type].faces[S.face]})`);
  if (type === 'carte') { S.phase = 'coins'; S.coinIdx = 0; S.coinDebut = Date.now(); $('#btnTerminer').disabled = false; $('#btnTerminer').textContent = 'Passer ce coin'; }
  else debutCercle();
}
function analyserCoin(E, k) {
  const i = S.coinIdx, { r, Q } = projection(), cible = Q(cibleCoin(r, i)), m = Math.min(petit.width, petit.height);
  const c = Etat.coin(petit, i, { cible, taille: R.taille });
  E.coin = c; E.msg = `Coin ${NOMS_COINS[i]}`;
  E.detail = 'Approchez le téléphone (environ 10 cm) et posez le coin de la carte dans l\'équerre.';
  const presque = c.pt && c.ecart < 0.1 && c.note > 0.25; // coin trouvé mais bord peu contrasté (tranche, ombre)
  if (!c.ok && !presque) { S.coinPlats = 0; S.coinPrev = null; return; }
  const bouge = S.coinPrev ? Math.hypot(c.pt[0] - S.coinPrev[0], c.pt[1] - S.coinPrev[1]) / m : 1; S.coinPrev = c.pt;
  const a = m * 0.2, p = c.pt, zone = [p, [p[0] + SX[i] * a, p[1]], [p[0] + SX[i] * a, p[1] + SY[i] * a], [p[0], p[1] + SY[i] * a]];
  const net = nettete(petit, zone);
  if (bouge > R.stab * 1.5) { E.msg = 'Ne bougez plus'; E.detail = 'Le coin est trouvé : tenez le téléphone immobile.'; S.coinPlats = 0; return; }
  if (net < R.netMin) { E.msg = 'Mise au point…'; E.detail = 'Si l\'image reste floue, éloignez un peu le téléphone.'; return; }
  E.ok = true; S.coinPlats += c.ok ? 1 : 0.25; E.msg = 'Parfait, ne bougez plus'; E.detail = '';
  if (S.coinPlats >= R.coinPlats) {
    S.coinVues[i] = decoupeCoin(i, [p[0] / k, p[1] / k], { a: c.v.a, b: c.v.b / k }, { a: c.h.a, b: c.h.b / k }); S.coinVues[i].net = net; S.coinVues[i].note = c.note;
    journal(`coin ${i} pris (netteté ${Math.round(net)})`);
    suivantCoin();
  }
}
/* Garde seulement la zone du coin (pleine résolution) : un peu de fond, et la carte vers l'intérieur. */
function decoupeCoin(i, pt, lv, lh) {
  const v = $('#video'), m = Math.min(v.videoWidth, v.videoHeight), ext = m * 0.12, int = m * 0.62;
  const x0 = Math.max(0, Math.round(SX[i] > 0 ? pt[0] - ext : pt[0] - int)), y0 = Math.max(0, Math.round(SY[i] > 0 ? pt[1] - ext : pt[1] - int));
  const x1 = Math.min(v.videoWidth, Math.round(SX[i] > 0 ? pt[0] + int : pt[0] + ext)), y1 = Math.min(v.videoHeight, Math.round(SY[i] > 0 ? pt[1] + int : pt[1] + ext));
  const c = document.createElement('canvas'); c.width = x1 - x0; c.height = y1 - y0; c.getContext('2d').drawImage(v, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
  return { canvas: c, pt: [pt[0] - x0, pt[1] - y0], v: { a: lv.a, b: lv.b + lv.a * y0 - x0 }, h: { a: lh.a, b: lh.b + lh.a * x0 - y0 } };
}
function suivantCoin() {
  S.coinIdx++; S.coinPlats = 0; S.coinPrev = null; S.coinDebut = Date.now();
  if (S.coinIdx >= 4) debutCercle();
}
function passerCoin() { journal(`coin ${S.coinIdx} passé`); suivantCoin(); }
function debutCercle() {
  S.phase = 'cercle'; S.ticks = new Set(); S.hist = [];
  if (lampeDispo && type === 'carte') { regleLampe(true); S.lampeCercle = true; }
  $('#btnTerminer').textContent = 'Terminer cette face'; $('#btnTerminer').disabled = true;
}

/* ---------- Fin d'une face, retournement ---------- */
/* Enregistre tout de suite les images brutes des faces finies : si l'assemblage échoue (mémoire), rien n'est perdu. */
let brouillonEnCours = Promise.resolve();
function sauverBrouillon() {
  const S0 = S;
  brouillonEnCours = brouillonEnCours.then(async () => {
    try {
      const faces = S0.faces.filter(Boolean);
      for (const F of faces) if (!F.brut) {
        const b = [];
        for (const [id, vu] of Object.entries(F.vues)) b.push({ nom: `${F.nom}-${id}.jpg`, blob: await versBlob(vu.canvas, id === 'centre' ? 0.9 : 0.85) });
        for (const [j, c] of (F.coins || []).entries()) if (c) b.push({ nom: `${F.nom}-coin-${j + 1}.jpg`, blob: await versBlob(c.canvas, 0.9) });
        for (const [j, e] of (F.echecs || []).entries()) b.push({ nom: `${F.nom}-echec-${j + 1}.jpg`, blob: await versBlob(e.canvas, 0.85) });
        F.brut = b; F.centreBlob = b[0].blob; F.miniBlob = await versBlob(mini(F.vues.centre.canvas), 0.8);
      }
      if (S0.assemble) return;
      await DB.put({ id: S0.idFiche, type, cree: new Date(S0.debut).toISOString(), faces: faces.map(f => f.nom), images: faces.map(f => f.centreBlob), mini: faces.map(f => f.miniBlob),
        brouillon: true, incomplet: true, champs: {}, brut: faces.flatMap(f => f.brut), diag: S0.diag });
    } catch (e) { console.error(e); journal('brouillon : ' + (e.message || e)); }
  });
  return brouillonEnCours;
}
function stockerFace() {
  S.faces[S.face] = { nom: TYPES[type].faces[S.face], vues: S.vues, lampe: S.lampeCercle, coins: S.coinVues, ticks: S.ticks.size, empreinte: S.empreinteFace, echecs: S.echecsGardes };
}
function finFace() {
  if (!S.vues.centre || (S.phase !== 'cercle' && S.phase !== 'cadre')) return;
  regleLampe(false); stockerFace(); journal(`face ${S.faces[S.face].nom} terminée (${S.ticks.size} segments)`);
  sauverBrouillon();
  if (S.face + 1 < TYPES[type].faces.length) {
    S.phase = 'retourner'; S.debutRetour = performance.now(); S.vuDisparu = false;
    $('#consigne2').textContent = type === 'carte' ? 'Retournez la carte' : 'Retournez le boîtier';
    $('#retourne').hidden = false; $('#consigne').textContent = ''; $('#detail').textContent = '';
  } else { clearInterval(boucle); boucle = null; setTimeout(assemblerTout, 30); }
}
function retournement(det) {
  const ecoule = performance.now() - S.debutRetour;
  if (!det.formatOk || det.confiance < 0.45) { S.vuDisparu = true; return; }
  if (ecoule < 1500) return;
  const e = ecart(empreinte(petit, det.quad), S.faces[S.face].empreinte);
  if (S.vuDisparu || e > 22) { $('#retourne').hidden = true; nouvelleFace(S.face + 1); }
}

/* ---------- Dessin du viseur ---------- */
function dessiner(E) {
  const cv = $('#overlay'), v = $('#video'), r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, r.width, r.height);
  $('#vue').dataset.phase = S ? S.phase : ''; $('#vue').dataset.coin = S ? S.coinIdx : '';
  $('#consigne').textContent = E.msg; $('#consigne').style.color = E.ok ? 'var(--ok)' : 'var(--ink)'; $('#detail').textContent = E.detail;
  if (!v.videoWidth || !S || S.phase === 'retourner') return;
  const { P } = projection(), g = cadreCible(r);
  croquis(x, r);
  if (S.phase === 'coins') return dessinerCoin(x, r, E, P);
  // cible du cercle : prochain segment manquant ; le cadre s'incline vers lui
  let cibleTick = null;
  if (S.phase === 'cercle') {
    const libres = [...Array(R.ticks).keys()].filter(i => !S.ticks.has(i));
    if (libres.length) {
      const cur = E.dir ? ((E.dir.a / (2 * Math.PI)) * R.ticks + R.ticks) % R.ticks : (S.derniereCible ?? 0);
      cibleTick = libres.sort((a, b) => Math.min(Math.abs(a - cur), R.ticks - Math.abs(a - cur)) - Math.min(Math.abs(b - cur), R.ticks - Math.abs(b - cur)))[0];
      S.derniereCible = cibleTick;
    }
  }
  const C = cibleTick == null ? cadreIncline(g, 0, 0) : cadreIncline(g, cibleTick / R.ticks * 2 * Math.PI, 0.2);
  // voile autour du cadre, puis équerres blanches aux quatre coins
  x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.rect(0, 0, r.width, r.height); C.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.closePath(); x.fill('evenodd');
  x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 4; x.lineCap = 'round'; x.lineJoin = 'round';
  for (let i = 0; i < 4; i++) {
    const p = C[i], a = C[(i + 3) % 4], b = C[(i + 1) % 4], f = 0.16;
    x.beginPath(); x.moveTo(p[0] + (a[0] - p[0]) * f, p[1] + (a[1] - p[1]) * f); x.lineTo(...p); x.lineTo(p[0] + (b[0] - p[0]) * f, p[1] + (b[1] - p[1]) * f); x.stroke();
  }
  if (S.phase === 'cadre' && S.plats) { // jauge « tenez à plat » le long du cadre
    const gx = g.cx - g.w / 2, gy = g.cy - g.h / 2, per = 2 * (g.w + g.h), lon = per * Math.min(1, S.plats / R.platRequis);
    x.strokeStyle = '#22d36b'; x.lineWidth = 6; x.setLineDash([lon, per]); x.beginPath(); x.moveTo(g.cx, gy); x.lineTo(gx + g.w, gy); x.lineTo(gx + g.w, gy + g.h); x.lineTo(gx, gy + g.h); x.lineTo(gx, gy); x.lineTo(g.cx, gy); x.stroke(); x.setLineDash([]);
  }
  if (E.q) {
    const pts = E.q.map(P);
    x.strokeStyle = E.ok ? '#22d36b' : '#ffb020'; x.lineWidth = E.ok ? 4 : 3; x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.closePath(); x.stroke();
  }
  if (S.phase !== 'cercle') return;
  // anneau de segments sur une ellipse autour du cadre
  const rx = Math.min(g.w / 2 + 30, r.width / 2 - 12), ry = Math.min(g.h / 2 + 30, r.height / 2 - 12);
  const pos = (a, d = 0) => [g.cx + Math.cos(a) * (rx + d), g.cy + Math.sin(a) * (ry + d)];
  for (let i = 0; i < R.ticks; i++) {
    const a = i / R.ticks * 2 * Math.PI, lit = S.ticks.has(i), [x0, y0] = pos(a, -7), [x1, y1] = pos(a, 7);
    x.strokeStyle = lit ? (S.lampeCercle ? '#ffb020' : '#22d36b') : 'rgba(255,255,255,.4)'; x.lineWidth = lit ? 7 : 5; x.lineCap = 'round';
    x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke();
  }
  if (cibleTick != null) { // flèche vers le segment visé
    const a = cibleTick / R.ticks * 2 * Math.PI, [ax, ay] = pos(a, -30);
    x.fillStyle = '#ffffff'; x.save(); x.translate(ax, ay); x.rotate(a); x.beginPath(); x.moveTo(16, 0); x.lineTo(-9, -11); x.lineTo(-9, 11); x.closePath(); x.fill(); x.restore();
  }
  if (E.dir) {
    const m = Math.min(1, E.dir.m / R.tickMax), px = g.cx + Math.cos(E.dir.a) * m * rx, py = g.cy + Math.sin(E.dir.a) * m * ry;
    x.fillStyle = E.dir.m >= R.tickMin && E.dir.m <= R.tickMax ? '#22d36b' : '#ffb020'; x.beginPath(); x.arc(px, py, 10, 0, 7); x.fill();
  }
}
/* Petit croquis en haut à gauche : la carte, les coins faits (verts) et le coin visé (orange), ou l'étape en cours. */
function croquis(x, r) {
  const w = 34, h = 48, x0 = 16, y0 = 20;
  x.save(); x.fillStyle = 'rgba(0,0,0,.55)'; x.beginPath(); x.roundRect ? x.roundRect(x0 - 8, y0 - 6, w + 16 + 118, h + 12, 10) : x.rect(x0 - 8, y0 - 6, w + 134, h + 12); x.fill();
  x.strokeStyle = '#f3f4f6'; x.lineWidth = 2; x.strokeRect(x0, y0, w, h);
  const pts = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]];
  if (S.phase === 'coins' || S.phase === 'cercle') pts.forEach((p, i) => {
    const fait = S.coinVues[i], cour = S.phase === 'coins' && i === S.coinIdx;
    if (!fait && !cour) return;
    x.fillStyle = cour ? '#ffb020' : '#22d36b'; x.beginPath(); x.arc(p[0], p[1], cour ? 6 + 2 * Math.sin(Date.now() / 150) : 5, 0, 7); x.fill();
  });
  const etapes = type === 'carte' ? ['1 · à plat', '2 · les 4 coins', '3 · cercle'] : ['1 · à plat', '2 · cercle'];
  const idx = S.phase === 'cadre' ? 0 : S.phase === 'coins' ? 1 : etapes.length - 1;
  x.font = '600 13px Barlow, sans-serif'; x.textBaseline = 'top';
  etapes.forEach((t, i) => { x.fillStyle = i === idx ? '#ffffff' : i < idx ? '#22d36b' : 'rgba(255,255,255,.45)'; x.fillText(t, x0 + w + 12, y0 + i * 17 - 1); });
  x.restore();
}
function dessinerCoin(x, r, E, P) {
  const i = S.coinIdx, [cx, cy] = cibleCoin(r, i), L = Math.min(r.width, r.height) * 0.28, sx = SX[i], sy = SY[i];
  // zone où doit se trouver la carte, puis grande équerre
  x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.rect(0, 0, r.width, r.height); x.rect(Math.min(cx, sx > 0 ? r.width : 0), Math.min(cy, sy > 0 ? r.height : 0), Math.abs((sx > 0 ? r.width : 0) - cx), Math.abs((sy > 0 ? r.height : 0) - cy)); x.fill('evenodd');
  x.strokeStyle = E.ok ? '#22d36b' : 'rgba(255,255,255,.95)'; x.lineWidth = 7; x.lineCap = 'round'; x.lineJoin = 'round';
  x.beginPath(); x.moveTo(cx + sx * L, cy); x.lineTo(cx, cy); x.lineTo(cx, cy + sy * L); x.stroke();
  if (E.coin && E.coin.pt) { // coin trouvé : ses deux bords
    const p = P(E.coin.pt), ln = L * 1.1;
    const dv = [E.coin.v.a * sy, sy], dh = [sx, E.coin.h.a * sx], nv = Math.hypot(...dv), nh = Math.hypot(...dh);
    x.strokeStyle = E.ok ? '#22d36b' : '#ffb020'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(p[0] + dh[0] / nh * ln, p[1] + dh[1] / nh * ln); x.lineTo(...p); x.lineTo(p[0] + dv[0] / nv * ln, p[1] + dv[1] / nv * ln); x.stroke();
    x.fillStyle = x.strokeStyle; x.beginPath(); x.arc(p[0], p[1], 6, 0, 7); x.fill();
  }
}

/* ---------- Assemblage ---------- */
const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
function recaler(B, d, Wt, Ht) {
  let best = [0, 0], bs = Infinity;
  for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) {
    let sum = 0, n = 0;
    for (let y = Math.round(Ht * 0.12); y < Ht * 0.88; y += 7) for (let x = Math.round(Wt * 0.12); x < Wt * 0.88; x += 7) {
      const i = (y * Wt + x) * 4, j = ((y + dy) * Wt + x + dx) * 4, a = lum(B, i), c = lum(d, j);
      if (a > 235 || c > 235) continue; sum += Math.abs(a - c); n++;
    }
    if (n && sum / n < bs) { bs = sum / n; best = [dx, dy]; }
  }
  if (!best[0] && !best[1]) return d;
  const r = new Uint8ClampedArray(d.length), [dx, dy] = best;
  for (let y = 0; y < Ht; y++) { const sy = Math.min(Ht - 1, Math.max(0, y + dy)); for (let x = 0; x < Wt; x++) { const sx = Math.min(Wt - 1, Math.max(0, x + dx)), i = (y * Wt + x) * 4, j = (sy * Wt + sx) * 4; r[i] = d[j]; r[i + 1] = d[j + 1]; r[i + 2] = d[j + 2]; r[i + 3] = 255; } }
  return r;
}
/* Ramène une vue à l'exposition de l'image de base (les vues du cercle sont prises lampe allumée). */
function egaliser(B, d, Wt, Ht) {
  const a = [], b = [];
  for (let y = Math.round(Ht * 0.15); y < Ht * 0.85; y += 9) for (let x = Math.round(Wt * 0.15); x < Wt * 0.85; x += 9) { const i = (y * Wt + x) * 4; a.push(lum(B, i)); b.push(lum(d, i)); }
  a.sort((x, y) => x - y); b.sort((x, y) => x - y);
  const k = Math.min(1.6, Math.max(0.6, (a[a.length >> 1] + 1) / (b[b.length >> 1] + 1)));
  if (Math.abs(k - 1) < 0.03) return d;
  const r = new Uint8ClampedArray(d.length); for (let i = 0; i < d.length; i += 4) { r[i] = d[i] * k; r[i + 1] = d[i + 1] * k; r[i + 2] = d[i + 2] * k; r[i + 3] = 255; }
  return r;
}
function dimensions(q0) {
  const L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const h = Math.max(L(q0[0], q0[3]), L(q0[1], q0[2])), w = Math.max(L(q0[0], q0[1]), L(q0[3], q0[2])), paysage = w > h;
  let [W, H] = TYPES[type].sortie; if (paysage) [W, H] = [H, W];
  const e = Math.min(1, Math.max(h, w) / Math.max(W, H) * 1.15);
  return { W: Math.round(W * e), H: Math.round(H * e), paysage };
}
const MARGE = 0.04;
function assemblerFace(F) {
  const ids = Object.keys(F.vues), dimn = dimensions(F.vues.centre.quad), { W, H, paysage } = dimn;
  const redr = ids.map(id => Etat.redresser(F.vues[id].canvas, F.vues[id].quad, paysage, { largeur: W, hauteur: H, marge: MARGE, source: F.vues[id].canvas }));
  const base = redr[ids.indexOf('centre')], ctx = base.getContext('2d'), Wt = base.width, Ht = base.height, od = ctx.getImageData(0, 0, Wt, Ht), B = od.data;
  const reg = {}; for (const [j, id] of ids.entries()) if (id !== 'centre') reg[id] = recaler(B, egaliser(B, redr[j].getContext('2d').getImageData(0, 0, Wt, Ht).data, Wt, Ht), Wt, Ht);
  const autres = Object.values(reg);
  let corr = 0, tot = 0;
  if (autres.length >= 2) {
    const pile = [...autres, B], n = pile.length, buf = new Float32Array(n), mx = Math.round(W * MARGE), my = Math.round(H * MARGE);
    let m = new Uint8Array(Wt * Ht);
    for (let y = my; y < Ht - my; y++) for (let x = mx; x < Wt - mx; x++) {
      const i = (y * Wt + x) * 4; tot++;
      for (let j = 0; j < n; j++) buf[j] = lum(pile[j], i);
      const med = Array.from(buf).sort((a, b) => a - b)[n >> 1];
      if (buf[n - 1] > 175 && buf[n - 1] > med + 30) m[y * Wt + x] = 1;
    }
    const morpho = (mm, garder) => { const r = new Uint8Array(mm.length); for (let y = 1; y < Ht - 1; y++) for (let x = 1; x < Wt - 1; x++) { const p = y * Wt + x; let c = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) c += mm[p + dy * Wt + dx]; r[p] = garder(c) ? 1 : 0; } return r; };
    for (let k = 0; k < 3; k++) m = morpho(m, c => c === 9);
    for (let k = 0; k < 6; k++) m = morpho(m, c => c > 0);
    const b2 = new Array(n - 1);
    for (let p = 0; p < m.length; p++) if (m[p]) {
      const i = p * 4; corr++;
      for (let ch = 0; ch < 3; ch++) { for (let j = 0; j < n - 1; j++) b2[j] = pile[j][i + ch]; b2.sort((a, b) => a - b); B[i + ch] = b2[(n - 2) >> 1]; }
    }
    ctx.putImageData(od, 0, 0);
  }
  // carte de surface (cercle lampe allumée) : là où un reflet de la lampe dépasse nettement l'image moyenne
  let surface = null;
  const L = ids.filter(id => id !== 'centre' && F.vues[id].lampe).map(id => reg[id]);
  if (L.length >= 3) {
    surface = document.createElement('canvas'); surface.width = Wt; surface.height = Ht;
    const sc = surface.getContext('2d'), sd = sc.createImageData(Wt, Ht), buf = new Float32Array(L.length);
    for (let p = 0; p < Wt * Ht; p++) {
      const i = p * 4; for (let j = 0; j < L.length; j++) buf[j] = lum(L[j], i);
      const tri = Array.from(buf).sort((a, b) => a - b), v = Math.min(255, Math.max(0, (tri[tri.length - 1] - tri[tri.length >> 1]) * 2.2));
      sd.data[i] = sd.data[i + 1] = sd.data[i + 2] = 255 - v; sd.data[i + 3] = 255;
    }
    sc.putImageData(sd, 0, 0);
  }
  // gros plans des coins, redressés à l'échelle de la carte
  const rect = { x: Math.round(W * MARGE), y: Math.round(H * MARGE), w: W, h: H }, coinsZoom = [];
  for (let i = 0; i < 4; i++) { const cv = (F.coins || [])[i]; if (!cv) { coinsZoom.push(null); continue; } try { coinsZoom.push(Grading.zoomCoin(base, rect, cv, i)); } catch (e) { console.error(e); coinsZoom.push(null); } }
  return { canvas: base, W, H, vues: ids.length, corrige: tot ? corr / tot : 0, surface, coinsZoom };
}
function centrageDe(canvas) {
  const det = Etat.detecter(canvas, { ratio: TYPES[type].ratio, tolerance: 0.03 });
  if (!det.formatOk || det.confiance < 0.45) return null;
  const card = Etat.redresser(canvas, det.quad, det.paysage), ins = Etat.proposerInterieur(card);
  if (!['l', 'r', 't', 'b'].every(k => ins[k + 'Auto'])) return { incomplet: true };
  const W = card.width, H = card.height, r = Etat.ratios({ L: 0, R: W - 1, T: 0, B: H - 1, l: ins.l, r: W - 1 - ins.r, t: ins.t, b: H - 1 - ins.b });
  return { gd: r.gd, hb: r.hb, pire: Math.max(r.gd, r.hb), autre: Math.min(r.gd, r.hb) };
}
const versBlob = (c, q = 0.92) => new Promise(ok => c.toBlob(ok, 'image/jpeg', q));
function mini(c) { const t = document.createElement('canvas'), k = 300 / c.height; t.height = 300; t.width = Math.round(c.width * k); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height); return t; }
async function assemblerTout() {
  $('#retourne').hidden = true; $('#consigne').textContent = 'Assemblage…'; $('#detail').textContent = 'Quelques secondes.';
  fermerCamera();
  try { localStorage.setItem('assemblage', S.idFiche); } catch (e) {}
  try { await assemblerTout2(); try { localStorage.removeItem('assemblage'); } catch (e) {} }
  catch (e) {
    console.error(e); journal('assemblage : ' + (e.message || e)); await brouillonEnCours;
    try { localStorage.removeItem('assemblage'); } catch (x) {}
    S = null; $('#vue').hidden = true; $('#fiche').hidden = true; $('#accueil').hidden = false;
    $('#errCam').textContent = `L'assemblage a échoué (${e.message || e}). Le scan est gardé avec ses images brutes : exportez-le pour que je l'analyse.`;
    renderListe();
  }
}
async function assemblerTout2() {
  await brouillonEnCours; // images brutes déjà enregistrées
  const faces = S.faces.filter(Boolean), res = [];
  const liberer = F => { for (const v of Object.values(F.vues)) v.canvas.width = v.canvas.height = 0; for (const c of F.coins || []) if (c) { c.canvas.width = c.canvas.height = 0; } for (const e of F.echecs || []) e.canvas.width = e.canvas.height = 0; };
  for (const F of faces) { $('#detail').textContent = `Face ${F.nom}…`; await new Promise(r => setTimeout(r, 20)); const r = assemblerFace(F); for (const z of r.coinsZoom) if (z) z.blob = await versBlob(z.canvas, 0.92); liberer(F); res.push(r); }
  const images = await Promise.all(res.map(r => versBlob(r.canvas))), minis = await Promise.all(res.map(r => versBlob(mini(r.canvas), 0.8)));
  const surfaces = {}, coins = {};
  for (const [i, r] of res.entries()) {
    if (r.surface) surfaces[faces[i].nom] = await versBlob(r.surface, 0.85);
    for (const [j, z] of r.coinsZoom.entries()) if (z) coins[`coin-${faces[i].nom}-${j + 1}`] = z.blob;
  }
  let centrage = null, notes = null;
  if (type === 'carte') {
    const cr = centrageDe(res[0].canvas), cv = res[1] ? centrageDe(res[1].canvas) : null;
    centrage = { recto: cr, verso: cv, beckett: cr && !cr.incomplet ? Notes.centrageBeckett(cr, cv && !cv.incomplet ? cv : null) : null };
    let g = null; try { g = Grading.estimer(res.map(r => ({ canvas: r.canvas, marge: MARGE, surface: r.surface, coinsZoom: r.coinsZoom }))); } catch (e) { console.error(e); }
    notes = { centrage: centrage.beckett, coins: g?.coins ?? null, bords: g?.bords ?? null, surface: g?.surface ?? null, source: 'estimation automatique hors ligne', details: g?.details || null };
    notes.globale = Notes.globale(notes); const gp = notes.globale == null ? Notes.globalePartielle(notes) : null; notes.provisoire = gp;
  }
  const capture = res.map((r, i) => ({ face: faces[i].nom, vues: r.vues, segments: faces[i].ticks, reflets_corriges: Math.round(r.corrige * 1000) / 10, taille: `${r.W}x${r.H}`, lampe: !!r.surface,
    coins: r.coinsZoom.map(z => z ? { echelle: z.sigma, correlation: z.correlation } : null) }));
  const incomplet = faces.length < TYPES[type].faces.length;
  // images brutes (mode diagnostic), déjà encodées à la fin de chaque face
  const brut = diagActif() ? faces.flatMap(F => F.brut || []) : [];
  const diag = { ...S.diag, duree_s: Math.round((Date.now() - S.debut) / 1000), faces: faces.map(F => ({ nom: F.nom, quads: Object.fromEntries(Object.entries(F.vues).map(([id, v]) => [id, v.quad.map(p => p.map(Math.round))])),
    coins: (F.coins || []).map(c => c ? { pt: c.pt.map(Math.round), net: Math.round(c.net), note: +c.note.toFixed(2) } : null), echecs: (F.echecs || []).map(e => e.raison) })) };
  S.resultat = { images, minis, surfaces, coins, centrage, notes, faces: faces.map(f => f.nom), capture, incomplet, brut, diag };
  window.__resultat = capture.concat([{ centrage, notes }]);
  // enregistré tout de suite : rien ne se perd, même si la fiche n'est pas remplie
  S.assemble = true;
  try { await DB.put(enregistrement({})); } catch (e) { $('#errCam').textContent = 'Impossible d\'enregistrer dans le téléphone : ' + (e.message || e); }
  afficherFiche(res);
}
function reduire(c, max) { const k = Math.min(1, max / Math.max(c.width, c.height)); if (k === 1) return c; const t = document.createElement('canvas'); t.width = Math.round(c.width * k); t.height = Math.round(c.height * k); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height); return t; }
function enregistrement(champs) {
  const R2 = S.resultat;
  return { id: S.idFiche, type, cree: new Date(S.debut).toISOString(), faces: R2.faces, images: R2.images, mini: R2.minis, surfaces: R2.surfaces, coins: R2.coins,
    notes: R2.notes, champs, centrage: R2.centrage, capture: R2.capture, incomplet: R2.incomplet, brut: R2.brut, diag: R2.diag };
}
function afficherFiche(res) {
  const R2 = S.resultat;
  $('#faces').innerHTML = R2.images.map((b, i) => `<figure><img alt="${esc(R2.faces[i])}" src="${URL.createObjectURL(b)}"><figcaption>${esc(R2.faces[i])} · ${R2.capture[i].vues} vues · reflets corrigés ${R2.capture[i].reflets_corriges.toLocaleString('fr-CH')} %</figcaption></figure>`).join('')
    + Object.entries(R2.surfaces).map(([f, b]) => `<figure><img alt="surface ${esc(f)}" src="${URL.createObjectURL(b)}"><figcaption>Surface ${esc(f)} (lampe, essai) : les traits sombres signalent rayures ou plis</figcaption></figure>`).join('');
  const zc = Object.entries(R2.coins);
  $('#coinsZoom').innerHTML = zc.length ? `<h3>Coins de près</h3><div class="coinsZoom">${zc.map(([n, b]) => `<figure><img alt="${esc(n)}" src="${URL.createObjectURL(b)}"><figcaption>${esc(n.replace('coin-', '').replace('-', ' '))}</figcaption></figure>`).join('')}</div>` : '';
  const c = R2.centrage;
  if (c) {
    const t = x => x && !x.incomplet ? `${x.gd}/${100 - x.gd} G/D · ${x.hb}/${100 - x.hb} H/B` : 'à mesurer dans le scanner';
    const N = R2.notes || {}, f = v => v == null ? '—' : String(v).replace('.', ',');
    const glob = N.globale != null ? f(N.globale) : N.provisoire ? f(N.provisoire.note) + '*' : '—';
    const gp = N.details && N.details.grosPlans && N.details.grosPlans.some(Boolean);
    $('#sousNotes').innerHTML = `<h3>Sous-notes indicatives (type Beckett)</h3><div class="notes"><div><b>${f(N.centrage)}</b><span>Centrage</span></div><div><b>${f(N.coins)}</b><span>Coins</span></div><div><b>${f(N.bords)}</b><span>Bords</span></div><div><b>${f(N.surface)}</b><span>Surface</span></div><div><b>${glob}</b><span>Globale</span></div></div>
     <p class="small">Estimation automatique faite dans le téléphone, sans réseau et sans identifier la carte. Centrage : recto ${esc(t(c.recto))}, verso ${esc(t(c.verso))}. Coins : ${gp ? 'mesurés sur les gros plans' : 'mesurés sur la vue d\'ensemble'}. ${N.surface == null ? 'Surface : non évaluée sans la lampe ; * note globale provisoire sur ' + (N.provisoire ? N.provisoire.criteres : 0) + ' critères. ' : ''}Indicatif : à vérifier sur les agrandissements dans le scanner, où Claude peut aussi affiner.</p>`;
  } else $('#sousNotes').innerHTML = '';
  $('#form').reset(); $('#refInfo').textContent = '';
  $('#ficheTitre').textContent = TYPES[type].nom + ' scanné' + (type === 'carte' ? 'e' : '') + (R2.incomplet ? ' (partiel)' : '');
  $('#ficheInfo').textContent = 'Déjà enregistrée dans le téléphone' + (R2.brut.length ? `, avec ${R2.brut.length} images brutes (mode diagnostic)` : '') + '. Complétez la fiche si vous voulez.';
  $('#vue').hidden = true; $('#fiche').hidden = false; scrollTo(0, 0);
}
$('#fJoueur').addEventListener('input', () => {
  const j = joueurParNom[$('#fJoueur').value.trim().toLowerCase()];
  $('#refInfo').innerHTML = j ? `Référence rookie : <b>${esc(j.carte_ref_texte)}</b> <button type="button" id="btnRef" style="min-height:32px;padding:2px 10px">Reprendre</button>` : '';
});
$('#refInfo').addEventListener('click', e => {
  if (e.target.id !== 'btnRef') return;
  const j = joueurParNom[$('#fJoueur').value.trim().toLowerCase()], m = /^(\d{4}(?:-\d{2})?)\s+(.+?)\s+#\s?([\w-]+)/.exec(j?.carte_ref_texte || '');
  if (m) { $('#fSaison').value = m[1]; $('#fSerie').value = m[2]; $('#fNumero').value = m[3]; }
});
$('#form').addEventListener('submit', async ev => {
  ev.preventDefault();
  const v = id => $(id).value.trim();
  const champs = { categorie: v('#fCat'), joueur: v('#fJoueur'), saison: v('#fSaison'), serie: v('#fSerie'), numero: v('#fNumero'), variante: v('#fVariante'), tirage: v('#fTirage'), statut: v('#fStatut'), prix: v('#fPrix'), lieu: v('#fLieu'), notes: v('#fNotes') };
  try { await DB.put(enregistrement(champs)); } catch (e) { $('#errCam').textContent = 'Impossible d\'enregistrer dans le téléphone : ' + (e.message || e); }
  S = null; $('#fiche').hidden = true; $('#accueil').hidden = false; renderListe();
});
$('#btnJeter').onclick = async () => {
  const b = $('#btnJeter'); if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Confirmer : supprimer ce scan'; return; }
  b.dataset.ok = ''; b.textContent = 'Supprimer ce scan';
  if (S && S.idFiche) { try { await DB.suppr(S.idFiche); } catch (e) {} }
  S = null; $('#fiche').hidden = true; $('#accueil').hidden = false; renderListe();
};
try { if (localStorage.getItem('assemblage')) { localStorage.removeItem('assemblage'); $('#errCam').textContent = 'Le dernier assemblage n\'a pas abouti (mémoire du téléphone ?). Le scan est gardé avec ses images brutes dans la liste : exportez-le pour analyse.'; } } catch (e) {}
$('#diag').checked = diagActif();
$('#diag').onchange = () => { try { localStorage.setItem('diag', $('#diag').checked ? '1' : '0'); } catch (e) {} };
addEventListener('pagehide', fermerCamera);

renderListe();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
