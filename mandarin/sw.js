// Généré par src/build.py. Garde l'appli disponible hors ligne.
const V='shuoxie-5e1119293b',F=["./", "ARPHICPL.txt", "app.js", "data.js", "icon-180.png", "icon-192.png", "icon-512.png", "index.html", "manifest.json", "overpass-latin-ext.woff2", "overpass-latin.woff2", "strokes.json", "style.css", "voice.js", "write.js"];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('shuoxie-')&&x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;e.respondWith(caches.open(V).then(c=>c.match(e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request)))});
