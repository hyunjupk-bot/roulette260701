/* 노트북 쪽 리모컨 연결 (Supabase Realtime Broadcast). 음원·녹음은 보내지 않음 */
(function(){
const $=s=>document.querySelector(s), KEY='ha.remote.token', dlg=$('#remDlg');
let sb,ctl,pairCh,seen=0,granted=false,token=localStorage.getItem(KEY)||'';
const client=()=>{if(!sb&&window.supabase&&window.HA_REMOTE)sb=supabase.createClient(HA_REMOTE.url,HA_REMOTE.key,{realtime:{params:{eventsPerSecond:10}}});return sb;};
const chan=n=>sb.channel(n,{config:{broadcast:{self:false,ack:false}}});
const out=(c,p)=>c&&c.send({type:'broadcast',event:'m',payload:p});
const live=()=>Date.now()-seen<15000;
const sendState=()=>out(ctl,{t:'state',...App.state()});
let libSig='';
function sendLib(force){
  const items=App.songs().map(s=>({i:s.id,t:s.title,c:s.composer||'',l:+s.level||1}));
  const sig=JSON.stringify(items); if(!force&&sig===libSig) return; libSig=sig;
  const N=120,total=Math.ceil(items.length/N);
  for(let n=0;n<total;n++) setTimeout(()=>out(ctl,{t:'lib',n,total,items:items.slice(n*N,n*N+N)}),n*120);
}
function join(){
  if(!token||!client()) return;
  if(ctl) sb.removeChannel(ctl);
  ctl=chan('ha-'+token);
  ctl.on('broadcast',{event:'m'},async({payload:p})=>{
    if(!p||!p.t) return;
    const was=live(); seen=Date.now();
    if(p.t==='hi'){if(!was)App.toast('📱 휴대폰이 연결되었습니다');if(granted&&dlg.open){granted=false;setTimeout(()=>dlg.close(),900);}sendState();sendLib(true);status();}
    else if(p.t==='ping'){if(!was){sendState();sendLib(true);}}
    else if(p.t==='unpair') unpair(false);
    else{const warn=await App.cmd(p);if(warn)out(ctl,{t:'warn',m:warn});sendState();}
  }).subscribe();
}
setInterval(()=>{if(ctl&&live()){sendState();sendLib(false);}},1000);
function status(){
  $('#remStatus').textContent=token?(live()?'✅ 휴대폰 연결됨':'🔗 짝지은 휴대폰이 있습니다. 휴대폰에서 리모컨을 열면 자동 연결됩니다.'):'아직 연결된 휴대폰이 없습니다.';
  $('#remUnpair').hidden=!token;
}
function unpair(notify){
  if(notify) out(ctl,{t:'bye'});
  const old=ctl; ctl=null; setTimeout(()=>old&&sb.removeChannel(old),notify?300:0);
  token=''; seen=0; localStorage.removeItem(KEY); status(); App.toast('휴대폰 연결을 해제했습니다');
}
function closePair(){if(pairCh){sb.removeChannel(pairCh);pairCh=null;}}
$('#btnRemote').onclick=()=>{
  if(!client()) return App.toast('리모컨 기능을 불러오지 못했습니다 (인터넷 연결 확인)');
  Core.ctx(); /* 이 클릭으로 노트북 소리 재생을 허용 */
  dlg.showModal(); closePair(); granted=false;
  const code=String(1000+crypto.getRandomValues(new Uint32Array(1))[0]%9000);
  const url=new URL('remote.html#'+code,location.href).href;
  $('#remCode').textContent=code; $('#remAsk').hidden=true; $('#remUrl').textContent=url;
  const q=qrcode(0,'M'); q.addData(url); q.make(); $('#remQr').innerHTML=q.createSvgTag({cellSize:6,margin:0,scalable:true});
  pairCh=chan('ha-pair-'+code);
  pairCh.on('broadcast',{event:'m'},({payload:p})=>{if(p&&p.t==='hello'){$('#remAskT').textContent=`“${String(p.dev||'휴대폰').slice(0,40)}”에서 연결을 요청했습니다. 허용할까요?`;$('#remAsk').hidden=false;}}).subscribe();
  status();
};
$('#remOk').onclick=()=>{
  if(ctl){sb.removeChannel(ctl);ctl=null;}
  token=[...crypto.getRandomValues(new Uint8Array(12))].map(b=>b.toString(36).padStart(2,'0')).join('');
  localStorage.setItem(KEY,token); granted=true; out(pairCh,{t:'grant',token}); join(); $('#remAsk').hidden=true;
  setTimeout(()=>{closePair();status();},800);
};
$('#remNo').onclick=()=>{out(pairCh,{t:'deny'});$('#remAsk').hidden=true;};
$('#remUnpair').onclick=()=>{if(confirm('연결된 휴대폰을 해제할까요?'))unpair(true);};
$('#remClose').onclick=()=>dlg.close();
dlg.addEventListener('close',closePair);
join();
})();
