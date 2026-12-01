'use strict';

const cacheName = 'accessmap-lpu-shell-v8';
const appFiles = [
  './index.html','./styles.css','./scene.css','./atlas.css','./experience.css','./field-guide.css',
  './campus-data.js','./routing.js','./qr.js','./scene.js','./app.js',
  './fonts/instrument-serif.woff2','./fonts/ibm-plex-sans.woff2'
];

self.addEventListener('install',event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(appFiles)).then(() => self.skipWaiting()));
});

self.addEventListener('activate',event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('accessmap-lpu-shell-') && key !==cacheName).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch',event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method!=='GET' || url.origin!==self.location.origin) return;
  if (request.mode==='navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('./index.html')));
    return;
  }
  if (appFiles.some(file => new URL(file,self.registration.scope).href===url.href)) {
    event.respondWith(fetch(request).then(async response => {
      if (response.ok) await caches.open(cacheName).then(cache => cache.put(request,response.clone())).catch(() => {});
      return response;
    }).catch(() => caches.match(request)));
  }
});
