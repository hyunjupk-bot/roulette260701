/* 드럼 반주기 서비스 워커: 앱 파일을 캐시해 오프라인에서도 실행 (음원 mp3는 캐시하지 않음) */
const CACHE='drum-player-v14';
const ASSETS=['./','./index.html','./drum-kit.svg','./manifest.webmanifest','./remote.html','./help.html','./remote.webmanifest','./remote-config.js','./vendor/supabase.js','./vendor/qrcode.js','./icons/icon-192.png','./icons/icon-512.png','./icons/maskable-512.png','./icons/apple-touch-icon.png','./icons/favicon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
/* 인터넷이 되면 항상 최신 파일을 받고(새 버전이 바로 적용), 안 되면 저장해 둔 파일로 실행 */
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
  e.respondWith(caches.open(CACHE).then(async c=>{
    try{const res=await fetch(r);if(res.ok)c.put(r,res.clone());return res}
    catch(err){const hit=await c.match(r,{ignoreSearch:true});if(hit)return hit;throw err}
  }));
});
