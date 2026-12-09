/* Offline: the app files are kept on the phone. Change VERSION at every update. */
const VERSION = 'capture-v11-56';
const FICHIERS = ['./', 'index.html', 'guides.js', 'offre.js', 'kit.js', 'capture.js', 'ui.js', 'jeux.js', 'analyse.js', 'etat.js', 'notes.js', 'grading.js', 'assemblage.js', 'mesure.js', 'noter.js', 'app.js', 'feuille-reference.pdf', 'feuille-reference-a4.pdf', 'feuille-reference.png', 'lecture.js', 'ligues.js', 'vision.js', 'vendor/tesseract.min.js', 'vendor/qrcode.min.js', 'rapport.js', 'vendor/jsQR.min.js', 'vendor/worker.min.js', 'vendor/tesseract-core-simd-lstm.wasm.js', 'vendor/tesseract-core-lstm.wasm.js', 'vendor/lang/eng.traineddata.gz', 'vendor/lang/fra.traineddata.gz', 'donnees/pokemon_noms.json', 'donnees/pokemon_cartes.json', 'zip.js', 'catalogue.json', 'donnees/signatures.json', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'favicon.svg', 'apple-touch-icon.png', 'polices/inter-latin-400-normal.woff2', 'polices/inter-latin-500-normal.woff2', 'polices/inter-latin-600-normal.woff2', 'polices/space-grotesk-latin-400-normal.woff2', 'polices/space-grotesk-latin-700-normal.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin && /\/catalogues\/catalogue-[^/]+\.json$/.test(url.pathname)) return; // big game catalogues: kept in the app database, not twice
  if (url.origin === location.origin) {
    // l'appli : réseau d'abord quand il y en a (mises à jour), sinon la copie gardée
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    // polices : copie gardée d'abord
    e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); return r; })));
  }
});
