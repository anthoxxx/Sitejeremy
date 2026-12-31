// The Paradise — 📲 le petit « service worker » qui permet d'installer le site comme une appli (écran d'accueil, PC).
// Il ne garde rien en mémoire : tout vient toujours du serveur (le site reste à jour). Sans connexion, il affiche une page « Pas de réseau ».
const OFFLINE = '/offline.html';
self.addEventListener('install', e => { e.waitUntil(caches.open('paradise-v1').then(c => c.add(OFFLINE)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return; // le reste passe normalement par le navigateur
  e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE)));
});
