/* 10밴드 이퀄라이저 (드럼 반주기와 같은 구성). 앱 반주와 내 음원 재생에 적용, 녹음에는 영향 없음 */
window.EQ=(function(){
const F=[31,62,125,250,500,1000,2000,4000,8000,16000];
const PRE={'플랫':[0,0,0,0,0,0,0,0,0,0],'하모니카 자리 비우기':[0,0,0,-1,-3,-5,-5,-3,-1,0],'선명하게':[-2,-2,-1,0,1,3,4,3,1,0],'부드럽게':[0,0,1,1,0,0,-2,-4,-5,-5],'저음 강조':[6,5,3,1,0,0,0,0,0,0],'라이브(V)':[4,3,1,-1,-2,-1,1,3,4,3]};
let vals=Core.LS.get('eq',null), on=Core.LS.get('eqOn',true);
if(!Array.isArray(vals)||vals.length!==10) vals=Array(10).fill(0);
let ac,nodes=[],gain;
const active=()=>on&&vals.some(v=>v);
function input(ctx){
  if(!nodes.length){
    ac=ctx;
    nodes=F.map((f,i)=>{const b=ac.createBiquadFilter();b.type=i===0?'lowshelf':i===9?'highshelf':'peaking';b.frequency.value=f;b.Q.value=1.1;return b;});
    nodes.reduce((a,b)=>(a.connect(b),b));
    gain=ac.createGain(); nodes[9].connect(gain); gain.connect(ac.destination); apply();
  }
  return nodes[0];
}
function apply(){
  if(!nodes.length) return;
  nodes.forEach((n,i)=>n.gain.value=on?vals[i]:0);
  gain.gain.value=on?Math.pow(10,-Math.max(0,...vals)/40):1;
}
/* 음원 파일은 이퀄라이저를 실제로 쓸 때만 연결 (한 번 연결하면 되돌릴 수 없음) */
let media=null, src=null;
function attach(el){
  const hook=()=>{
    if(!el.src||!(active()||media===el)) return;
    const c=Core.ctx();
    if(media!==el){if(src)src.disconnect();src=c.createMediaElementSource(el);src.connect(input(c));media=el;}
  };
  el.addEventListener('play',hook); attach.hook=()=>{if(!el.paused)hook();};
}

const $=s=>document.querySelector(s);
const dlg=$('#eqDlg');
function save(){
  Core.LS.set('eq',vals);Core.LS.set('eqOn',on);apply();
  if(active()){if(!nodes.length)input(Core.ctx());attach.hook&&attach.hook();}
  render();
}
function set(i,v){vals[i]=Math.max(-12,Math.min(12,Math.round(v*2)/2));save();}
$('#eqBands').innerHTML=F.map((f,i)=>`<div class="band"><span class="db">0</span><div class="fader" data-i="${i}" tabindex="0" role="slider" aria-valuemin="-12" aria-valuemax="12" aria-label="${f}Hz"><div class="slot"></div><div class="knob"></div></div><span class="fq">${f<1000?f:f/1000+'k'}</span></div>`).join('');
$('#eqPre').innerHTML=Object.keys(PRE).map(n=>`<button class="sm" data-n="${n}">${n}</button>`).join('');
document.querySelectorAll('.fader').forEach(fd=>{
  const i=+fd.dataset.i, move=e=>{const r=fd.getBoundingClientRect();set(i,12-Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))*24);};
  fd.onpointerdown=e=>{fd.setPointerCapture(e.pointerId);move(e);};
  fd.onpointermove=e=>{if(fd.hasPointerCapture(e.pointerId))move(e);};
  fd.ondblclick=()=>set(i,0);
  fd.onkeydown=e=>{const k={ArrowUp:.5,ArrowRight:.5,ArrowDown:-.5,ArrowLeft:-.5}[e.key];if(k){e.preventDefault();set(i,vals[i]+k);}};
});
$('#eqPre').onclick=e=>{const b=e.target.closest('[data-n]');if(b){vals=[...PRE[b.dataset.n]];on=true;save();}};
$('#eqOn').onchange=e=>{on=e.target.checked;save();};
$('#eqClose').onclick=()=>dlg.close();
function render(){
  $('#eqOn').checked=on;
  document.querySelectorAll('.fader').forEach(fd=>{const v=vals[+fd.dataset.i];fd.querySelector('.knob').style.top=(12-v)/24*100+'%';fd.parentNode.querySelector('.db').textContent=(v>0?'+':'')+v;fd.setAttribute('aria-valuenow',v);});
  document.querySelectorAll('#eqPre button').forEach(b=>b.classList.toggle('on',String(PRE[b.dataset.n])===String(vals)));
}
document.addEventListener('click',e=>{if(e.target.closest('[data-eq]')){dlg.showModal();render();}});
render();
return {input,attach,active};
})();
