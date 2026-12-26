// Met l'application (jamais les documents) en réserve pour qu'elle s'ouvre sans réseau.
// Changer VERSION à chaque modification d'un fichier de ce dossier.
const VERSION = 'justificatifs-1';
const FICHIERS = ['./', 'app.js', 'db.js', 'image.js', 'pdf.js', 'styles.css', 'manifest.webmanifest', 'icones/180.png', 'icones/192.png', 'icones/512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(n => n.startsWith('justificatifs-') && n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
