/* 온라인이면 최신본, 오프라인이면 저장본 */
const CACHE='harmonica-v7';
const FILES=['./','index.html','style.css','songs.js','core.js','eq.js','harp.js','guide.html','app.js','manifest.webmanifest','help.html','remote.html','remote.webmanifest','host.js','remote-config.js','vendor/supabase.js','vendor/qrcode.js','icons/icon-192.png','icons/favicon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('harmonica-')&&x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method!=='GET'||new URL(r.url).origin!==location.origin) return;
  e.respondWith(fetch(r.url,{cache:'no-cache'}).then(res=>{if(res.ok){const c=res.clone();caches.open(CACHE).then(x=>x.put(r,c));}return res;}).catch(()=>caches.match(r,{ignoreSearch:true})));
});
