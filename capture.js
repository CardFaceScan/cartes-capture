/* Capture de cartes, version « scan de visage » : cadre, cercle, retournement, assemblage sans reflets,
   fiche rapide, lot hors ligne exporté en .zip. Aucune vidéo n'est enregistrée ni envoyée. */
{
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TYPES = {
  carte: { nom: 'Carte', ratio: 0.714, faces: ['recto', 'verso'], sortie: [1400, 1960] },
  boitier: { nom: 'Boîtier PSA', ratio: 0.617, faces: ['face', 'dos'], sortie: [1400, 2270] }
};
const R = { taille: 720, periode: 120, remplMin: 0.08, remplMax: 0.82, stab: 0.012, stabCercle: 0.03, netMin: 22, plat: 0.018, tickMin: 0.022, tickMax: 0.13, ticks: 24, secteurs: 8, finTicks: 20, platRequis: 4 };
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
  $('#liste').innerHTML = L.length ? L.map(c => `<div class="item"><img alt="${esc(c.faces[0])}" src="${u(c.mini[0])}"><img alt="${esc(c.faces[1] || '')}" src="${u(c.mini[1])}"><div><b>${esc(c.champs.joueur || 'Carte non identifiée')}</b><span class="small">${esc([c.champs.saison, c.champs.serie, c.champs.numero && '#' + c.champs.numero].filter(Boolean).join(' '))}<br>${esc([c.champs.categorie, c.notes && (c.notes.globale ?? c.notes.provisoire?.note) != null ? 'note estimée ' + String(c.notes.globale ?? c.notes.provisoire.note + '*').replace('.', ',') : null, c.champs.prix, c.champs.statut].filter(Boolean).join(' · '))}${c.exporte ? ' · <span class="ok">transférée</span>' : ''}</span></div><button type="button" data-suppr="${esc(c.id)}" style="min-height:38px;padding:4px 10px">Retirer</button></div>`).join('')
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
    cartes.push({ id: c.id, type: c.type, cree: c.cree, faces: c.faces, fichiers: f, champs: c.champs, centrage: c.centrage, notes: c.notes, capture: c.capture });
  }
  fichiers.unshift({ nom: 'manifest.json', donnees: JSON.stringify({ format: 'capture-cartes', version: 1, exporte: new Date().toISOString(), cartes }, null, 1) });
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

/* ---------- Déroulé du scan ---------- */
function nouvelleFace(i) {
  S.face = i; S.phase = 'cadre'; S.plats = 0; S.vues = {}; S.ticks = new Set(); S.lampeVues = {}; S.lampeTicks = new Set(); S.hist = []; S.echecs = 0;
  $('#titre').textContent = `${TYPES[type].nom} · ${TYPES[type].faces[i]}`; $('#btnTerminer').disabled = true; $('#btnTerminer').textContent = 'Terminer cette face';
}
$('#btnScan').onclick = async () => {
  if (!(await ouvrirCamera())) return;
  S = { faces: [], resultats: [], empreinte: null };
  nouvelleFace(0);
  $('#accueil').hidden = true; $('#fiche').hidden = true; $('#vue').hidden = false;
  clearInterval(boucle); boucle = setInterval(analyser, R.periode);
};
$('#btnFermer').onclick = () => { fermerCamera(); S = null; $('#vue').hidden = true; $('#accueil').hidden = false; renderListe(); };
$('#btnTerminer').onclick = () => { if (S.phase === 'lampe') return finLampe(); finFace(); };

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

/* ---------- Cadre cible : la taille idéale de la carte à l'écran ---------- */
function cadreCible(r) {
  const ratio = TYPES[type].ratio, h = Math.min(r.height * 0.68, r.width * 0.72 / ratio), w = h * ratio; // carte ≈ 72 % de la largeur : environ 18–22 cm, au-dessus de la distance minimale de mise au point
  return { cx: r.width / 2, cy: r.height / 2, w, h };
}
function projection() {
  const cv = $('#overlay'), v = $('#video'), r = cv.getBoundingClientRect();
  const s = Math.max(r.width / v.videoWidth, r.height / v.videoHeight), ox = (r.width - v.videoWidth * s) / 2, oy = (r.height - v.videoHeight * s) / 2, kk = petit.width / v.videoWidth;
  return { r, P: ([px, py]) => [ox + px / kk * s, oy + py / kk * s] };
}
/* Taille et position de la carte par rapport au cadre blanc (1 = parfait). */
function placement(q) {
  const { r, P } = projection(), g = cadreCible(r), pts = q.map(P), L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const haut = (L(pts[0], pts[3]) + L(pts[1], pts[2])) / 2, larg = (L(pts[0], pts[1]) + L(pts[3], pts[2])) / 2;
  const cx = pts.reduce((a, p) => a + p[0], 0) / 4, cy = pts.reduce((a, p) => a + p[1], 0) / 4;
  return { taille: Math.max(haut, larg) / g.h, decal: Math.hypot(cx - g.cx, cy - g.cy) / g.h };
}

/* ---------- Boucle d'analyse ---------- */
function analyser() {
  if (enCours || !S) return; enCours = true;
  try {
    const v = $('#video'); if (!v.videoWidth) return;
    const k = Math.min(1, R.taille / Math.max(v.videoWidth, v.videoHeight));
    petit.width = Math.round(v.videoWidth * k); petit.height = Math.round(v.videoHeight * k);
    petit.getContext('2d', { willReadFrequently: true }).drawImage(v, 0, 0, petit.width, petit.height);
    const det = Etat.detecter(petit, { ratio: TYPES[type].ratio, tolerance: 0.035, taille: R.taille });
    const E = { q: null, ok: false, msg: '', detail: '' };
    if (S.phase === 'retourner') { retournement(det); dessiner(E); return; }
    if (!det.formatOk || det.confiance < 0.5) {
      S.echecs++; S.plats = 0;
      E.msg = S.echecs > 25 ? 'Le fond se confond avec la carte' : 'Placez la carte dans le cadre';
      E.detail = S.echecs > 25 ? 'Posez-la sur un tissu uni et contrasté, sans objet autour.' : 'Toute la carte visible, avec un peu de fond autour.';
    } else {
      S.echecs = 0; E.q = det.quad;
      S.hist.push(det.quad); if (S.hist.length > 3) S.hist.shift();
      const diag = Math.hypot(petit.width, petit.height), prev = S.hist[S.hist.length - 2];
      const bouge = prev ? Math.max(...det.quad.map((p, i) => Math.hypot(p[0] - prev[i][0], p[1] - prev[i][1]))) / diag : 1;
      const net = nettete(petit, det.quad), refl = reflets(petit, det.quad), dir = direction(det.quad);
      Object.assign(E, { dir, refl });
      const cercle = S.phase === 'cercle' || S.phase === 'lampe';
      const pl = placement(det.quad), souple = S.phase === 'cercle' || S.phase === 'lampe';
      E.place = pl;
      if (det.touche || pl.taille > (souple ? 1.2 : 1.12)) { E.msg = 'Reculez un peu'; E.detail = 'La carte doit tenir dans le cadre blanc.'; S.plats = 0; }
      else if (pl.taille < (souple ? 0.75 : 0.82)) { E.msg = 'Rapprochez-vous'; E.detail = 'Faites remplir le cadre blanc par la carte.'; S.plats = 0; }
      else if (pl.decal > (souple ? 0.22 : 0.12)) { E.msg = 'Centrez la carte dans le cadre'; E.detail = 'Déplacez le téléphone sans l\'incliner.'; S.plats = 0; }
      else if (bouge > (cercle ? R.stabCercle : R.stab)) { E.msg = cercle ? 'Plus lentement' : 'Ne bougez plus'; E.detail = cercle ? 'Le cercle se fait doucement, en 5 à 10 secondes.' : 'Tenez le téléphone immobile un instant.'; S.plats = 0; }
      else if (net < R.netMin) { E.msg = 'Mise au point…'; E.detail = 'Si l\'image reste floue, éloignez un peu le téléphone.'; }
      else if (S.phase === 'cadre') {
        if (dir.m > R.plat) { E.msg = 'Tenez le téléphone bien à plat'; E.detail = 'Juste au-dessus de la carte, parallèle à elle.'; S.plats = 0; }
        else { E.ok = true; S.plats++; E.msg = 'Parfait, ne bougez plus'; E.detail = '';
          garder(S.vues, 'centre', det.quad, net, refl, k, true);
          if (S.plats >= R.platRequis) { S.empreinteFace = empreinte(petit, det.quad); S.phase = 'cercle'; } }
      } else {
        E.ok = true;
        const t = ((Math.round(((dir.a + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * R.ticks)) % R.ticks);
        const ticks = S.phase === 'lampe' ? S.lampeTicks : S.ticks, vues = S.phase === 'lampe' ? S.lampeVues : S.vues;
        if (dir.m >= R.tickMin && dir.m <= R.tickMax) {
          ticks.add(t);
          const sect = Math.floor(t / (R.ticks / R.secteurs));
          garder(vues, 's' + sect, det.quad, net, refl, k, false);
        }
        if (dir.m > R.tickMax) { E.msg = 'Un peu moins incliné'; E.detail = 'Quelques degrés suffisent.'; }
        else { E.msg = S.phase === 'lampe' ? 'Cercle avec la lampe' : 'Déplacez lentement le téléphone en cercle'; E.detail = `${ticks.size} / ${R.ticks}${S.phase === 'lampe' ? ' · la lampe révèle les rayures' : ' · suivez la flèche'}`; }
        $('#btnTerminer').disabled = ticks.size < 6;
        if (ticks.size >= R.finTicks) { if (S.phase === 'lampe') finLampe(); else finFace(); }
      }
    }
    S.dernier = E; dessiner(E);
  } catch (e) { console.error(e); } finally { enCours = false; }
}
function garder(vues, cle, q, net, refl, k, centre) {
  const score = net * (1 - Math.min(0.9, refl * 20)), ex = vues[cle];
  if (ex && ex.score >= score) return;
  const v = $('#video'), c = ex ? ex.canvas : document.createElement('canvas');
  c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
  vues[cle] = { canvas: c, quad: q.map(([x, y]) => [x / k, y / k]), score, refl, net };
}

/* ---------- Fin d'une face, lampe, retournement ---------- */
function finFace() {
  if (S.phase !== 'cercle' && S.phase !== 'cadre') return;
  if (!S.vues.centre) return;
  if (lampeDispo && type === 'carte' && !S.lampeFaite) {
    S.phase = 'lampe'; S.lampeFaite = true; regleLampe(true);
    $('#btnTerminer').textContent = 'Passer la lampe'; $('#btnTerminer').disabled = false;
    return;
  }
  cloreFace();
}
function finLampe() { regleLampe(false); cloreFace(); }
function cloreFace() {
  const nom = TYPES[type].faces[S.face];
  S.faces[S.face] = { nom, vues: S.vues, lampeVues: S.lampeVues, ticks: S.ticks.size, empreinte: S.empreinteFace };
  S.lampeFaite = false;
  if (S.face + 1 < TYPES[type].faces.length) {
    S.phase = 'retourner'; S.debutRetour = performance.now(); S.vuDisparu = false;
    $('#consigne2').textContent = type === 'carte' ? 'Retournez la carte' : 'Retournez le boîtier';
    $('#retourne').hidden = false; $('#consigne').textContent = ''; $('#detail').textContent = '';
  } else { clearInterval(boucle); boucle = null; setTimeout(assemblerTout, 30); }
}
function retournement(det) {
  const ecoule = performance.now() - S.debutRetour;
  if (!det.formatOk || det.confiance < 0.5) { S.vuDisparu = true; return; }
  if (ecoule < 1500) return;
  const e = ecart(empreinte(petit, det.quad), S.faces[S.face].empreinte);
  if (S.vuDisparu || e > 22) { $('#retourne').hidden = true; nouvelleFace(S.face + 1); }
}

/* ---------- Dessin du viseur ---------- */
function dessiner(E) {
  const cv = $('#overlay'), v = $('#video'), r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, r.width, r.height);
  if (!v.videoWidth || !S || S.phase === 'retourner') return;
  const { P } = projection(), g = cadreCible(r), gx = g.cx - g.w / 2, gy = g.cy - g.h / 2;
  // voile autour du cadre, puis cadre blanc en équerres (la taille idéale de la carte)
  x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.rect(0, 0, r.width, r.height); x.rect(gx, gy, g.w, g.h); x.fill('evenodd');
  const c = Math.min(g.w, g.h) * 0.14; x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 4; x.lineCap = 'round';
  for (const [px, py, sx, sy] of [[gx, gy, 1, 1], [gx + g.w, gy, -1, 1], [gx + g.w, gy + g.h, -1, -1], [gx, gy + g.h, 1, -1]]) { x.beginPath(); x.moveTo(px, py + sy * c); x.lineTo(px, py); x.lineTo(px + sx * c, py); x.stroke(); }
  if (S.phase === 'cadre' && S.plats) { // jauge « tenez à plat » le long du cadre
    const per = 2 * (g.w + g.h), lon = per * Math.min(1, S.plats / R.platRequis);
    x.strokeStyle = '#22d36b'; x.lineWidth = 6; x.setLineDash([lon, per]); x.beginPath(); x.moveTo(g.cx, gy); x.lineTo(gx + g.w, gy); x.lineTo(gx + g.w, gy + g.h); x.lineTo(gx, gy + g.h); x.lineTo(gx, gy); x.lineTo(g.cx, gy); x.stroke(); x.setLineDash([]);
  }
  if (E.q) {
    const pts = E.q.map(P);
    x.strokeStyle = E.ok ? '#22d36b' : '#ffb020'; x.lineWidth = E.ok ? 4 : 3; x.lineJoin = 'round'; x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.closePath(); x.stroke();
  }
  // anneau de segments sur une ellipse autour du cadre
  const rx = Math.min(g.w / 2 + 30, r.width / 2 - 12), ry = Math.min(g.h / 2 + 30, r.height / 2 - 12);
  const pos = (a, d = 0) => [g.cx + Math.cos(a) * (rx + d), g.cy + Math.sin(a) * (ry + d)];
  const ticks = S.phase === 'lampe' ? S.lampeTicks : S.ticks, actif = S.phase === 'cercle' || S.phase === 'lampe';
  if (actif) {
    for (let i = 0; i < R.ticks; i++) {
      const a = i / R.ticks * 2 * Math.PI, lit = ticks.has(i), [x0, y0] = pos(a, -7), [x1, y1] = pos(a, 7);
      x.strokeStyle = lit ? (S.phase === 'lampe' ? '#ffb020' : '#22d36b') : 'rgba(255,255,255,.4)'; x.lineWidth = lit ? 7 : 5; x.lineCap = 'round';
      x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke();
    }
    if (E.dir) {
      const libres = [...Array(R.ticks).keys()].filter(i => !ticks.has(i));
      if (libres.length) { // flèche vers le prochain segment manquant
        const cur = ((E.dir.a / (2 * Math.PI)) * R.ticks + R.ticks) % R.ticks;
        const cible = libres.sort((a, b) => Math.min(Math.abs(a - cur), R.ticks - Math.abs(a - cur)) - Math.min(Math.abs(b - cur), R.ticks - Math.abs(b - cur)))[0];
        const a = cible / R.ticks * 2 * Math.PI, [ax, ay] = pos(a, -30);
        x.fillStyle = '#ffffff'; x.save(); x.translate(ax, ay); x.rotate(a); x.beginPath(); x.moveTo(16, 0); x.lineTo(-9, -11); x.lineTo(-9, 11); x.closePath(); x.fill(); x.restore();
      }
      const m = Math.min(1, E.dir.m / R.tickMax), px = g.cx + Math.cos(E.dir.a) * m * rx, py = g.cy + Math.sin(E.dir.a) * m * ry;
      x.fillStyle = E.dir.m >= R.tickMin && E.dir.m <= R.tickMax ? '#22d36b' : '#ffb020'; x.beginPath(); x.arc(px, py, 10, 0, 7); x.fill();
    }
  }
  $('#consigne').textContent = E.msg; $('#consigne').style.color = E.ok ? 'var(--ok)' : 'var(--ink)'; $('#detail').textContent = E.detail;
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
  const autres = redr.filter(c => c !== base).map(c => recaler(B, c.getContext('2d').getImageData(0, 0, Wt, Ht).data, Wt, Ht));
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
  // carte de surface (passage lampe) : là où un reflet de la lampe dépasse nettement l'image moyenne
  let surface = null;
  const lids = Object.keys(F.lampeVues || {});
  if (lids.length >= 3) {
    const L = lids.map(id => recaler(B, Etat.redresser(F.lampeVues[id].canvas, F.lampeVues[id].quad, paysage, { largeur: W, hauteur: H, marge: MARGE, source: F.lampeVues[id].canvas }).getContext('2d').getImageData(0, 0, Wt, Ht).data, Wt, Ht));
    surface = document.createElement('canvas'); surface.width = Wt; surface.height = Ht;
    const sc = surface.getContext('2d'), sd = sc.createImageData(Wt, Ht), buf = new Float32Array(L.length);
    for (let p = 0; p < Wt * Ht; p++) {
      const i = p * 4; for (let j = 0; j < L.length; j++) buf[j] = lum(L[j], i);
      const tri = Array.from(buf).sort((a, b) => a - b), v = Math.min(255, Math.max(0, (tri[tri.length - 1] - tri[tri.length >> 1]) * 2.2));
      sd.data[i] = sd.data[i + 1] = sd.data[i + 2] = 255 - v; sd.data[i + 3] = 255;
    }
    sc.putImageData(sd, 0, 0);
  }
  return { canvas: base, W, H, vues: ids.length, corrige: tot ? corr / tot : 0, surface };
}
function centrageDe(canvas) {
  const det = Etat.detecter(canvas, { ratio: TYPES[type].ratio, tolerance: 0.03 });
  if (!det.ok) return null;
  const card = Etat.redresser(canvas, det.quad, det.paysage), ins = Etat.proposerInterieur(card);
  if (!['l', 'r', 't', 'b'].every(k => ins[k + 'Auto'])) return { incomplet: true };
  const W = card.width, H = card.height, r = Etat.ratios({ L: 0, R: W - 1, T: 0, B: H - 1, l: ins.l, r: W - 1 - ins.r, t: ins.t, b: H - 1 - ins.b });
  return { gd: r.gd, hb: r.hb, pire: Math.max(r.gd, r.hb), autre: Math.min(r.gd, r.hb) };
}
const versBlob = (c, q = 0.92) => new Promise(ok => c.toBlob(ok, 'image/jpeg', q));
function mini(c) { const t = document.createElement('canvas'), k = 300 / c.height; t.height = 300; t.width = Math.round(c.width * k); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height); return t; }
async function assemblerTout() {
  $('#consigne').textContent = 'Assemblage…'; $('#detail').textContent = 'Quelques secondes.';
  await new Promise(r => setTimeout(r, 30));
  const res = [];
  for (const F of S.faces) { res.push(assemblerFace(F)); await new Promise(r => setTimeout(r, 10)); }
  fermerCamera();
  const images = await Promise.all(res.map(r => versBlob(r.canvas))), minis = await Promise.all(res.map(r => versBlob(mini(r.canvas), 0.8)));
  const surfaces = {}; for (const [i, r] of res.entries()) if (r.surface) surfaces[S.faces[i].nom] = await versBlob(r.surface, 0.85);
  let centrage = null, notes = null;
  if (type === 'carte') {
    const cr = centrageDe(res[0].canvas), cv = res[1] ? centrageDe(res[1].canvas) : null;
    centrage = { recto: cr, verso: cv, beckett: cr && !cr.incomplet ? Notes.centrageBeckett(cr, cv && !cv.incomplet ? cv : null) : null };
    let g = null; try { g = Grading.estimer(res.map(r => ({ canvas: r.canvas, marge: MARGE, surface: r.surface }))); } catch (e) { console.error(e); }
    notes = { centrage: centrage.beckett, coins: g?.coins ?? null, bords: g?.bords ?? null, surface: g?.surface ?? null, source: 'estimation automatique hors ligne', details: g?.details || null };
    notes.globale = Notes.globale(notes); const gp = notes.globale == null ? Notes.globalePartielle(notes) : null; notes.provisoire = gp;
  }
  S.resultat = { images, minis, surfaces, centrage, notes, faces: S.faces.map(f => f.nom), capture: res.map((r, i) => ({ face: S.faces[i].nom, vues: r.vues, segments: S.faces[i].ticks, reflets_corriges: Math.round(r.corrige * 1000) / 10, taille: `${r.W}x${r.H}`, lampe: !!r.surface })) };
  window.__resultat = S.resultat.capture.concat([{ centrage, notes }]);
  afficherFiche(res);
}
function afficherFiche(res) {
  const R2 = S.resultat;
  $('#faces').innerHTML = R2.images.map((b, i) => `<figure><img alt="${esc(R2.faces[i])}" src="${URL.createObjectURL(b)}"><figcaption>${esc(R2.faces[i])} · ${R2.capture[i].vues} vues · reflets corrigés ${R2.capture[i].reflets_corriges.toLocaleString('fr-CH')} %</figcaption></figure>`).join('')
    + Object.entries(R2.surfaces).map(([f, b]) => `<figure><img alt="surface ${esc(f)}" src="${URL.createObjectURL(b)}"><figcaption>Surface ${esc(f)} (lampe, essai) : les traits sombres signalent rayures ou plis</figcaption></figure>`).join('');
  const c = R2.centrage;
  if (c) {
    const t = x => x && !x.incomplet ? `${x.gd}/${100 - x.gd} G/D · ${x.hb}/${100 - x.hb} H/B` : 'à mesurer dans le scanner';
    const N = R2.notes || {}, f = v => v == null ? '—' : String(v).replace('.', ',');
    const glob = N.globale != null ? f(N.globale) : N.provisoire ? f(N.provisoire.note) + '*' : '—';
    $('#sousNotes').innerHTML = `<h3>Sous-notes indicatives (type Beckett)</h3><div class="notes"><div><b>${f(N.centrage)}</b><span>Centrage</span></div><div><b>${f(N.coins)}</b><span>Coins</span></div><div><b>${f(N.bords)}</b><span>Bords</span></div><div><b>${f(N.surface)}</b><span>Surface</span></div><div><b>${glob}</b><span>Globale</span></div></div>
     <p class="small">Estimation automatique faite dans le téléphone, sans réseau et sans identifier la carte. Centrage : recto ${esc(t(c.recto))}, verso ${esc(t(c.verso))}. ${N.surface == null ? 'Surface : non évaluée sans la lampe ; * note globale provisoire sur ' + (N.provisoire ? N.provisoire.criteres : 0) + ' critères. ' : ''}Indicatif : à vérifier sur les agrandissements dans le scanner, où Claude peut aussi affiner.</p>`;
  } else $('#sousNotes').innerHTML = '';
  $('#form').reset(); $('#refInfo').textContent = '';
  $('#ficheTitre').textContent = TYPES[type].nom + ' scanné' + (type === 'carte' ? 'e' : '');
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
  const v = id => $(id).value.trim(), R2 = S.resultat;
  const fiche = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), type, cree: new Date().toISOString(), faces: R2.faces, images: R2.images, mini: R2.minis, surfaces: R2.surfaces,
    notes: R2.notes, champs: { categorie: v('#fCat'), joueur: v('#fJoueur'), saison: v('#fSaison'), serie: v('#fSerie'), numero: v('#fNumero'), variante: v('#fVariante'), tirage: v('#fTirage'), statut: v('#fStatut'), prix: v('#fPrix'), lieu: v('#fLieu'), notes: v('#fNotes') },
    centrage: R2.centrage, capture: R2.capture };
  try { await DB.put(fiche); } catch (e) { $('#errCam').textContent = 'Impossible d\'enregistrer dans le téléphone : ' + (e.message || e); }
  S = null; $('#fiche').hidden = true; $('#accueil').hidden = false; renderListe();
});
$('#btnJeter').onclick = () => { const b = $('#btnJeter'); if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Confirmer l\'abandon'; return; } b.dataset.ok = ''; b.textContent = 'Abandonner ce scan'; S = null; $('#fiche').hidden = true; $('#accueil').hidden = false; };
addEventListener('pagehide', fermerCamera);

renderListe();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
