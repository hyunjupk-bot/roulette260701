/* 드럼 반주기 서비스 워커: 앱 파일을 캐시해 오프라인에서도 실행 (음원 mp3는 캐시하지 않음) */
const CACHE='drum-player-v10';
const ASSETS=['./','./index.html','./drum-kit.svg','./manifest.webmanifest','./remote.html','./help.html','./remote.webmanifest','./remote-config.js','./vendor/supabase.js','./vendor/qrcode.js','./icons/icon-192.png','./icons/icon-512.png','./icons/maskable-512.png','./icons/apple-touch-icon.png','./icons/favicon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
/* 캐시 먼저 보여주고 뒤에서 최신본으로 갱신 (다음 실행 때 새 버전 적용) */
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
  e.respondWith(caches.open(CACHE).then(async c=>{
    const hit=await c.match(r,{ignoreSearch:true});
    const net=fetch(r).then(res=>{if(res.ok)c.put(r,res.clone());return res}).catch(()=>hit);
    return hit||net;
  }));
});
