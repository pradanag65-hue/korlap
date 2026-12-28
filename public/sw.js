const C='lap-v33',F=['./','index.html','manifest.webmanifest','korlap-192.png','korlap-512.png','logo-transjogja.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>Promise.all(F.map(u=>c.add(u).catch(()=>{})))).then(()=>skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(Promise.all(['lap-v33','lap-v33'].map(k=>caches.delete(k))).then(()=>clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!='GET'||new URL(r.url).origin!=location.origin||new URL(r.url).pathname.startsWith('/api/'))return;
e.respondWith(fetch(r).then(x=>{const k=x.clone();if(x.ok)caches.open(C).then(c=>c.put(r,k));return x}).catch(()=>caches.match(r,{ignoreSearch:true})))});
