(function(){
const {KEYS,toBars,barLen,breath,Store,LS}=Core;
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LEVEL=['','입문','중급','고급'], SOL=['쉼','도','레','미','파','솔','라','시'];
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const today=()=>new Date().toLocaleDateString('ko-KR');
function toast(m){const t=$('#toast');t.textContent=m;t.style.display='block';clearTimeout(t._h);t._h=setTimeout(()=>t.style.display='none',2600);}

const set=Object.assign({key:'C',names:'num',breath:true,big:false,contrast:false,zoom:1,countIn:true},LS.get('set',{}));
let mine=LS.get('mine',[]), favs=LS.get('favs',[]), recent=LS.get('recent',[]);
let queue=LS.get('queue',[]), nextTimer=0;
const saveSet=()=>{LS.set('set',set);applySet();};
function applySet(){document.body.classList.toggle('big',set.big);document.body.classList.toggle('contrast',set.contrast);document.body.classList.toggle('nobreath',!set.breath);document.documentElement.style.setProperty('--zoom',set.zoom);}
const allSongs=()=>SONGS.concat(mine);
const songById=id=>allSongs().find(s=>s.id===id);

/* ---------- 화면 전환 ---------- */
const TABS=[['home','홈','ic-home'],['lib','악보','ic-lib'],['play','연습실','ic-play'],['shelf','내 서재','ic-shelf'],['set','설정','ic-set']];
const icon=i=>`<svg viewBox="0 0 64 64"><use href="#${i}"/></svg>`;
$('#nav').innerHTML=TABS.map(t=>`<button data-go="${t[0]}">${icon(t[2])}${t[1]}</button>`).join('');
let view='home';
function go(v){
  if(view==='play'||view==='edit') leave();
  view=v;
  $$('.view').forEach(x=>x.classList.toggle('show',x.id==='v-'+v));
  $$('#nav button').forEach(b=>b.classList.toggle('on',b.dataset.go===v));
  ({home:renderHome,lib:renderLib,play:renderPlay,edit:renderEdit,shelf:renderShelf,set:renderSet})[v]();
  scrollTo(0,0);
}
function cancelNext(){clearTimeout(nextTimer);nextTimer=0;}
function leave(){cancelNext();stopPlay();stopRec(true);const a=$('#backAudio');if(a)a.pause();releaseWake();}
document.addEventListener('click',e=>{const g=e.target.closest('[data-go]');if(g){g.dataset.go==='new'?newSong():go(g.dataset.go);}});

function songCard(s){
  const own=!!s.mine;
  return `<div class="song" data-song="${esc(s.id)}" tabindex="0"><div class="inf"><b>${esc(s.title)}</b><span>${esc(s.composer||'')} · ${s.meter}/4</span></div>
  ${own?'<span class="badge mine">내 편곡</span>':''}<span class="badge l${+s.level||1}">${LEVEL[+s.level||1]}</span>
  <button class="sm" data-q="${esc(s.id)}" aria-label="대기곡에 추가">＋대기</button>
  <button class="star" data-fav="${esc(s.id)}" aria-label="내 서재에 저장">${favs.includes(s.id)?'★':'☆'}</button></div>`;
}
function bindCards(root){
  $$('[data-song]',root).forEach(el=>{
    const open=()=>openSong(el.dataset.song);
    el.onclick=e=>{const w=e.target.closest('[data-q]');if(w){qAdd(w.dataset.q);return;}const f=e.target.closest('[data-fav]');if(f){const id=f.dataset.fav;favs=favs.includes(id)?favs.filter(x=>x!==id):favs.concat(id);LS.set('favs',favs);f.textContent=favs.includes(id)?'★':'☆';if(view==='shelf')renderShelf();return;}open();};
    el.onkeydown=e=>{if(e.key==='Enter'&&e.target===el)open();};
  });
}

/* ---------- 대기곡: 앞에서부터 꺼내 연주 ---------- */
const queued=()=>queue.map(songById).filter(Boolean);
function saveQueue(){LS.set('queue',queue);renderQueue();}
function qAdd(id){
  const s=songById(id); if(!s) return;
  if(queue.length>=100) return toast('대기곡은 100곡까지입니다');
  queue=queued().map(x=>x.id).concat(id); saveQueue(); toast(`대기곡에 담았습니다: ${s.title}`);
}
function qDel(i){queue=queued().map(x=>x.id);queue.splice(i,1);saveQueue();}
/* 대기곡을 꺼내 열고 바로 연주 */
function qPlay(i){
  const s=queued()[i]; if(!s) return '대기곡이 없습니다';
  if(rec) return '녹음 중에는 곡을 바꿀 수 없습니다';
  qDel(i); openSong(s.id); startPlay();
}
function songEnded(){
  const recording=!!rec; stopPlay(); if(recording){if(rec.withBacking)stopRec();return;}
  const s=queued()[0]; if(!s||view!=='play') return;
  toast(`3초 뒤 다음 곡: ${s.title}`);
  nextTimer=setTimeout(()=>{nextTimer=0;if(view==='play'&&!player.playing&&!rec)qPlay(0);},3000);
}
function renderQueue(){
  const box=$('#queue'); if(!box) return;
  const l=queued();
  box.innerHTML=l.map((s,i)=>`<div class="row"><b>${i+1}. ${esc(s.title)}</b><span class="sp"></span><button class="sm" data-qp="${i}">▶ 연주</button><button class="sm" data-qd="${i}">삭제</button></div>`).join('')
    ||'<div class="empty">대기곡이 없습니다. 악보 목록에서 ＋대기를 눌러 담아 보세요.</div>';
  $('#qnext').disabled=$('#qclear').disabled=!l.length;
  $$('[data-qp]',box).forEach(b=>b.onclick=()=>{const w=qPlay(+b.dataset.qp);if(w)toast(w);});
  $$('[data-qd]',box).forEach(b=>b.onclick=()=>qDel(+b.dataset.qd));
}

/* ---------- 홈 ---------- */
function renderHome(){
  const r=recent.map(x=>songById(x.id)).filter(Boolean);
  const day=Math.floor(Date.now()/864e5);
  const picks=[0,1,2].map(k=>SONGS[(day+k*5)%SONGS.length]);
  $('#v-home').innerHTML=`<div class="deck">
   ${[['lib','악보 찾기','ic-lib'],['play','연습실','ic-play'],['new','악보 만들기','ic-edit'],['shelf','내 서재','ic-shelf']].map(d=>`<button class="dk" data-go="${d[0]}"><span class="cap">${icon(d[2])}</span>${d[1]}</button>`).join('')}
   <a class="dk" href="guide.html"><span class="cap">${icon('ic-guide')}</span>입문 가이드</a>
  </div>
  <div class="card"><h2>이어서 연습</h2>${r[0]?songCard(r[0]):'<div class="empty">아직 연습한 곡이 없습니다. 아래 추천 곡으로 시작해 보세요.</div>'}</div>
  <div class="card"><h2>오늘의 추천 3곡</h2><div class="grid">${picks.map(songCard).join('')}</div></div>
  <div class="card"><h2>난이도별</h2><div class="row">${[1,2,3].map(l=>`<button data-lv="${l}" class="badge l${l}">${LEVEL[l]}</button>`).join('')}</div></div>`;
  bindCards($('#v-home'));
  $$('[data-lv]').forEach(b=>b.onclick=()=>{filter.level=b.dataset.lv;go('lib');});
}

/* ---------- 악보 목록 ---------- */
const filter={q:'',genre:'',level:'',sort:'base'};
function renderLib(){
  const genres=[...new Set(allSongs().map(s=>s.genre).filter(Boolean))];
  const opt=(v,t,c)=>`<option value="${esc(v)}" ${v===c?'selected':''}>${esc(t)}</option>`;
  $('#v-lib').innerHTML=`<div class="card"><div class="row">
   <input type="search" id="q" placeholder="곡명·작곡가 검색 (초성 가능: ㅂㅉ)" value="${esc(filter.q)}" style="flex:1;min-width:180px">
   <select id="fg">${opt('','모든 장르',filter.genre)}${genres.map(g=>opt(g,g,filter.genre)).join('')}</select>
   <select id="fl">${opt('','모든 난이도',filter.level)}${[1,2,3].map(l=>opt(String(l),LEVEL[l],filter.level)).join('')}</select>
   <select id="fs">${opt('base','기본순',filter.sort)}${opt('name','이름순',filter.sort)}${opt('level','난이도순',filter.sort)}</select></div>
   <div class="row"><span class="hint" id="cnt"></span><span class="sp"></span><button data-go="new">+ 새 악보</button><button id="imp">악보 가져오기</button></div></div>
   <div class="grid" id="libList"></div>`;
  const draw=()=>{
    const q=filter.q;
    const l=allSongs().filter(s=>(Core.match(s.title,q)||Core.match(s.composer,q))&&(!filter.genre||s.genre===filter.genre)&&(!filter.level||String(s.level)===filter.level));
    if(filter.sort==='name')l.sort((a,b)=>a.title.localeCompare(b.title,'ko'));
    if(filter.sort==='level')l.sort((a,b)=>a.level-b.level);
    $('#cnt').textContent=l.length+'곡';
    $('#libList').innerHTML=l.map(songCard).join('')||'<div class="empty">검색 결과가 없습니다. 검색어나 필터를 바꿔 보세요.</div>';
    bindCards($('#libList'));
  };
  $('#q').oninput=e=>{filter.q=e.target.value;draw();};
  [['#fg','genre'],['#fl','level'],['#fs','sort']].forEach(([s,k])=>$(s).onchange=e=>{filter[k]=e.target.value;draw();});
  $('#imp').onclick=()=>$('#fJson').click();
  draw();
}

/* ---------- 악보 그리기 ---------- */
function noteHTML(n,bi,ni){
  const hole=set.names==='hole'&&n.d?Core.holeOf(n)||'✕':null;
  const dots=k=>!hole&&k>0?'•'.repeat(k):'';
  const base=n.len>=1?1:n.len>=.5?.5:.25;
  const u=base===1?0:base===.5?1:2;
  let tail='';
  if(n.len>=1){ const whole=Math.floor(n.len); if(n.len-whole===.5&&whole===1) tail='.'; else tail=' –'.repeat(whole-1)+(n.len>whole?' .':''); }
  else if(n.len===base*1.5) tail='.';
  const br=breath(n);
  const name=hole??(set.names==='sol'?SOL[n.d]:n.d);
  return `<div class="n" data-b="${bi}" data-n="${ni}"><span class="up">${dots(n.o)}</span>
   <span class="num">${!hole&&n.a>0?'<sup>♯</sup>':!hole&&n.a<0?'<sup>♭</sup>':''}${name}${tail}</span><span class="u u${u}"></span><span class="dn">${dots(-n.o)}</span>
   <span class="br ${br}">${br==='b'?'불':br==='d'?'마':br==='x'?'⚠':'&nbsp;'}</span>${n.ly?`<span class="ly">${esc(n.ly)}</span>`:''}</div>`;
}
function scoreHTML(bars,meter){
  return `<div class="score">${bars.map((b,i)=>{
    const len=barLen(b), edge=i===0||i===bars.length-1, bad=len>meter||(len<meter&&!edge);
    return `<div class="bar ${bad?'bad':''}" data-bar="${i}"><div class="ch"><span>${esc(b.chord)}</span><i>${i+1}${bad?` (${len}/${meter}박)`:''}</i></div><div class="notes">${b.notes.map((n,j)=>noteHTML(n,i,j)).join('')}</div></div>`;
  }).join('')}</div>`;
}

/* ---------- 연습실 ---------- */
const player=Core.Player();
let cur=null; /* {song,bars,bpm,from,to} */
const play={melody:true,backing:true,metro:false,loop:false};
let practiceSec=0;
setInterval(()=>{if(view==='play'&&(player.playing||rec)){practiceSec++;const t=$('#timer');if(t)t.textContent=mmss(practiceSec);}},1000);
const mmss=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');

function openSong(id){
  const s=songById(id); if(!s) return;
  if(view==='play') leave();
  const bars=toBars(s);
  cur={song:s,bars,bpm:s.bpm,from:0,to:bars.length-1}; practiceSec=0;
  recent=[{id,at:Date.now()}].concat(recent.filter(x=>x.id!==id)).slice(0,20); LS.set('recent',recent);
  view=''; go('play');
}
const opts=()=>({bpm:cur.bpm,key:set.key,melody:play.melody,backing:play.backing,metro:play.metro,loop:play.loop,countIn:set.countIn});
function mark(e){
  $$('#v-play .n.now').forEach(x=>x.classList.remove('now'));
  const el=$(`#v-play .n[data-b="${e.bar}"][data-n="${e.idx}"]`);
  if(!el) return; el.classList.add('now');
  const r=el.getBoundingClientRect();
  if(r.top<80||r.bottom>innerHeight-240) scrollBy({top:r.top-innerHeight*.3,behavior:'smooth'});
}
function startPlay(){ cancelNext(); const lead=player.start(cur.bars,cur.song.meter,cur.from,cur.to,opts,mark,songEnded); $('#play').textContent='⏹ 정지'; keepAwake(); return lead; }
function stopPlay(){ cancelNext(); player.stop(); $$('.n.now').forEach(x=>x.classList.remove('now')); const b=$('#play'); if(b)b.textContent='▶ 연주'; }
let wake=null;
async function keepAwake(){try{if(!wake&&navigator.wakeLock){wake=await navigator.wakeLock.request('screen');wake.onrelease=()=>wake=null;}}catch(e){}}
function releaseWake(){if(wake){wake.release().catch(()=>{});wake=null;}}

async function renderPlay(){
  const v=$('#v-play');
  if(!cur){v.innerHTML='<div class="card empty">연습할 곡을 먼저 골라 주세요.<br><br><button class="pri" data-go="lib">악보 고르기</button></div>';return;}
  const s=cur.song;
  const keyOpt=Object.keys(KEYS).map(k=>`<option ${k===set.key?'selected':''}>${k}</option>`).join('');
  const barOpt=sel=>cur.bars.map((_,i)=>`<option value="${i}" ${i===sel?'selected':''}>${i+1}</option>`).join('');
  v.innerHTML=`<div class="card">
   <div class="row"><h2 style="margin:0">${esc(s.title)}</h2><span class="badge l${+s.level||1}">${LEVEL[+s.level||1]}</span><span class="sp"></span><span class="hint">연습 <b id="timer">${mmss(practiceSec)}</b></span></div>
   <div class="hint">${esc(s.composer||'')}${s.basis?' · '+esc(s.basis):''} · ${s.meter}/4</div>
   <div class="row noprint"><button id="edit">악보 편집</button><button id="nm">${{num:'계명으로',sol:'구멍 번호로',hole:'숫자보로'}[set.names]||'계명으로'}</button><button id="br" class="${set.breath?'on':''}">불기·마시기</button>
    <button id="zm">작게</button><button id="zp">크게</button><button id="pr">인쇄</button></div>
   ${scoreHTML(cur.bars,s.meter)}
   <p class="hint noprint">불 = 내쉬기, 마 = 들이마시기. 음표를 누르면 그 마디부터 연주합니다.</p></div>
  <div class="player">
   <div class="row"><button class="pri big-play" id="play">▶ 연주</button><button id="recb">● 녹음</button>
    <button data-t="melody" class="${play.melody?'on':''}">멜로디</button><button data-t="backing" class="${play.backing?'on':''}">반주</button>
    <button data-t="metro" class="${play.metro?'on':''}">메트로놈</button><button data-t="loop" class="${play.loop?'on':''}">🔁 반복</button><button data-eq>🎚️ 이퀄라이저</button></div>
   <div class="row"><label>빠르기 <input type="range" id="bpm" min="40" max="200" value="${cur.bpm}"><b id="bpmv">${cur.bpm}</b></label>
    <label>하모니카 조 <select id="key">${keyOpt}</select></label>
    <label>마디 <select id="from">${barOpt(cur.from)}</select> ~ <select id="to">${barOpt(cur.to)}</select></label></div>
  </div>
  <div class="card noprint"><div class="row"><h2 style="margin:0">대기곡</h2><span class="sp"></span><button class="sm" id="qnext">다음 곡 ▶</button><button class="sm" id="qclear">모두 비우기</button><button class="sm" data-go="lib">곡 담기</button></div><div id="queue"></div></div>
  <div class="card noprint"><h2>내 음원으로 반주</h2><div class="row"><input type="search" id="tq" placeholder="음원 검색 (초성 가능)" style="flex:1;min-width:160px"></div><div class="row"><select id="track" style="flex:1;min-width:160px"><option value="">음원을 고르세요</option></select><button data-add>+ 음원 추가</button><button data-dir>📁 음원 폴더</button></div>
   <audio id="backAudio" class="full" controls hidden></audio>
   <div class="row" id="abRow" hidden><label>속도 <input type="range" id="rate" min="0.5" max="1.5" step="0.05" value="1"><b id="ratev">1.00배</b></label><button id="ma">A 지점</button><button id="mb">B 지점</button><button id="mc">구간 해제</button><span class="hint" id="abv"></span></div></div>
  <div class="card noprint"><h2>녹음 비교</h2><div class="hint">반주 소리가 함께 녹음되지 않도록 이어폰 사용을 권합니다.</div><div id="takes"></div></div>`;
  v.querySelector('.score').onclick=e=>{const b=e.target.closest('[data-bar]');if(!b)return;cur.from=+b.dataset.bar;if(cur.to<cur.from)cur.to=cur.bars.length-1;$('#from').value=cur.from;$('#to').value=cur.to;markLoop();startPlay();};
  $('#play').onclick=()=>{if(player.playing){stopPlay();if(rec)stopRec();}else{$('#backAudio').pause();startPlay();}};
  $('#recb').onclick=()=>rec?stopRec():startRec();
  $$('[data-t]',v).forEach(b=>b.onclick=()=>{const k=b.dataset.t;play[k]=!play[k];b.classList.toggle('on',play[k]);});
  $('#bpm').oninput=e=>{cur.bpm=+e.target.value;$('#bpmv').textContent=cur.bpm;};
  $('#key').onchange=e=>{set.key=e.target.value;saveSet();};
  $('#from').onchange=e=>{cur.from=+e.target.value;if(cur.to<cur.from){cur.to=cur.from;$('#to').value=cur.to;}stopPlay();markLoop();};
  $('#to').onchange=e=>{cur.to=+e.target.value;if(cur.from>cur.to){cur.from=cur.to;$('#from').value=cur.from;}stopPlay();markLoop();};
  const redraw=()=>{stopPlay();stopRec(true);saveSet();renderPlay();};
  $('#nm').onclick=()=>{set.names={num:'sol',sol:'hole'}[set.names]||'num';redraw();};
  $('#br').onclick=e=>{set.breath=!set.breath;e.target.classList.toggle('on',set.breath);saveSet();};
  $('#zm').onclick=()=>{set.zoom=Math.max(.7,set.zoom-.1);saveSet();};
  $('#zp').onclick=()=>{set.zoom=Math.min(2,set.zoom+.1);saveSet();};
  $('#pr').onclick=()=>print();
  $('#edit').onclick=()=>editSong(s);
  $('#qnext').onclick=()=>{const w=qPlay(0);if(w)toast(w);};
  $('#qclear').onclick=()=>{queue=[];saveQueue();};
  markLoop(); renderQueue(); setupTracks(); renderTakes();
}
function markLoop(){const partial=cur.from>0||cur.to<cur.bars.length-1;$$('#v-play .bar').forEach((b,i)=>b.classList.toggle('loop',partial&&i>=cur.from&&i<=cur.to));}

/* ---------- 음원 파일·폴더 ---------- */
let folderFiles=[]; /* {id,name,file()} */
async function addAudio(files){
  let n=0;
  for(const f of files){ if(!f.type.startsWith('audio/')&&!/\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(f.name)) continue;
    try{await Store.put('audio',{id:uid(),name:f.name,blob:f,date:today()});n++;}catch(e){toast('저장 공간이 부족해 일부 파일을 담지 못했습니다');break;} }
  toast(n?`음원 ${n}개를 추가했습니다`:'추가할 음원 파일이 없습니다'); refreshAudioUI();
}
const isAudio=name=>/\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(name);
async function scanDir(dir,prefix,depth){
  for await(const [name,h] of dir.entries()){
    if(h.kind==='file'&&isAudio(name)) folderFiles.push({id:'dir:'+prefix+name,name:prefix+name,file:()=>h.getFile()});
    else if(h.kind==='directory'&&depth<3) await scanDir(h,prefix+name+'/',depth+1);
  }
}
async function useDir(h){folderFiles=[];await scanDir(h,'',0);folderFiles.sort((a,b)=>a.name.localeCompare(b.name,'ko'));toast(`폴더에서 음원 ${folderFiles.length}개를 찾았습니다`);refreshAudioUI();}
async function pickDir(){
  if(!window.showDirectoryPicker){$('#fDir').click();return;}
  try{const h=await showDirectoryPicker();await Store.put('kv',h,'dir');await useDir(h);}catch(e){if(e.name!=='AbortError')toast('폴더를 열지 못했습니다');}
}
async function reconnectDir(){
  const h=await Store.get('kv','dir'); if(!h) return;
  if(await h.requestPermission({mode:'read'})==='granted') await useDir(h);
}
async function tracks(){
  const added=(await Store.all('audio')).map(a=>({id:a.id,name:a.name,added:true,file:async()=>a.blob}));
  return added.concat(folderFiles);
}
document.addEventListener('click',e=>{if(e.target.closest('[data-add]'))$('#fAudio').click();if(e.target.closest('[data-dir]'))pickDir();});
$('#fAudio').onchange=e=>{addAudio([...e.target.files]);e.target.value='';};
$('#fDir').onchange=e=>{folderFiles=[...e.target.files].filter(f=>isAudio(f.name)).map(f=>{const p=f.webkitRelativePath||f.name;return {id:'dir:'+p,name:p,file:async()=>f};});e.target.value='';toast(`음원 ${folderFiles.length}개를 찾았습니다`);refreshAudioUI();};
function refreshAudioUI(){if(view==='play')setupTracks();if(view==='shelf')renderShelf();}
let audioUrl=null;
async function setupTracks(){
  const sel=$('#track'); if(!sel) return;
  const list=await tracks(), links=LS.get('links',{}), au=$('#backAudio');
  const fill=()=>{const keep=sel.value, q=$('#tq').value, l=list.filter(t=>t.id===keep||Core.match(t.name,q));
    sel.innerHTML=`<option value="">${q?`검색 결과 ${list.filter(t=>Core.match(t.name,q)).length}개`:'음원을 고르세요'}</option>`+l.map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');sel.value=keep;};
  sel.value=''; fill(); $('#tq').oninput=fill;
  EQ.attach(au);
  let A=null,B=null;
  const show=()=>$('#abv').textContent=A==null&&B==null?'':`구간 ${A==null?'처음':mmss(A)} ~ ${B==null?'끝':mmss(B)}`;
  const load=async id=>{
    const t=list.find(x=>x.id===id); au.pause(); A=B=null; show();
    au.hidden=$('#abRow').hidden=!t; if(!t) return;
    try{if(audioUrl)URL.revokeObjectURL(audioUrl);audioUrl=URL.createObjectURL(await t.file());au.src=audioUrl;au.preservesPitch=true;au.playbackRate=+$('#rate').value;}catch(e){toast('음원을 열지 못했습니다. 폴더를 다시 연결해 주세요');}
  };
  sel.onchange=()=>{if(sel.value)links[cur.song.id]=sel.value;else delete links[cur.song.id];LS.set('links',links);load(sel.value);};
  au.onplay=()=>{stopPlay();au.playbackRate=+$('#rate').value;keepAwake();};
  au.onerror=()=>toast('재생할 수 없는 음원입니다. 다른 파일을 골라 주세요');
  au.ontimeupdate=()=>{if(B!=null&&au.currentTime>=B)au.currentTime=A||0;};
  $('#rate').oninput=e=>{au.playbackRate=+e.target.value;$('#ratev').textContent=(+e.target.value).toFixed(2)+'배';};
  $('#ma').onclick=()=>{A=au.currentTime;if(B!=null&&B<=A)B=null;show();};
  $('#mb').onclick=()=>{if(au.currentTime>(A||0)+.5){B=au.currentTime;show();}else toast('A 지점보다 뒤에서 눌러 주세요');};
  $('#mc').onclick=()=>{A=B=null;show();};
  const linked=links[cur.song.id]; if(linked&&list.some(t=>t.id===linked)){$('#tq').value='';fill();sel.value=linked;load(linked);}
}

/* ---------- 녹음 ---------- */
let rec=null, recBusy=false;
async function startRec(){
  if(!navigator.mediaDevices||!window.MediaRecorder) return toast('이 브라우저는 녹음을 지원하지 않습니다');
  stopPlay(); $('#backAudio').pause();
  if(recBusy) return; recBusy=true;
  let stream;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});}
  catch(e){return toast('마이크 사용을 허용해 주세요');}
  finally{recBusy=false;}
  if(view!=='play'){stream.getTracks().forEach(t=>t.stop());return;}
  const mr=new MediaRecorder(stream), chunks=[];
  const meta={songId:cur.song.id,title:cur.song.title,from:cur.from,to:cur.to,bpm:cur.bpm,key:set.key,lead:0};
  const me=rec={mr,stream,withBacking:!play.loop,discard:false};
  mr.ondataavailable=e=>e.data.size&&chunks.push(e.data);
  mr.onstop=async()=>{
    stream.getTracks().forEach(t=>t.stop());
    if(me.discard||!chunks.length) return;
    try{await Store.put('takes',{...meta,id:uid(),date:new Date().toLocaleString('ko-KR'),blob:new Blob(chunks,{type:mr.mimeType})});toast('녹음을 저장했습니다');}
    catch(e){toast('녹음을 저장하지 못했습니다');}
    renderTakes();
  };
  mr.start(); meta.lead=startPlay();
  const b=$('#recb'); b.textContent='■ 녹음 끝'; b.classList.add('rec'); document.body.classList.add('recording');
}
function stopRec(discard){
  if(!rec) return; document.body.classList.remove('recording'); const r=rec; rec=null; r.discard=!!discard;
  if(r.mr.state!=='inactive') r.mr.stop();
  stopPlay(); const b=$('#recb'); if(b){b.textContent='● 녹음';b.classList.remove('rec');}
}
async function drawWave(cv,blob){
  try{
    const buf=await Core.ctx().decodeAudioData(await blob.arrayBuffer()), d=buf.getChannelData(0);
    const w=cv.width=cv.clientWidth||300, h=cv.height=48, g=cv.getContext('2d'), step=Math.max(1,Math.floor(d.length/w));
    g.fillStyle='#c9a24b';
    for(let x=0;x<w;x++){let m=0;for(let i=x*step;i<(x+1)*step&&i<d.length;i+=8)m=Math.max(m,Math.abs(d[i]));g.fillRect(x,h/2-m*h/2,1,Math.max(1,m*h));}
  }catch(e){}
}
const urls=[];
function takeEl(t,withCompare){
  const url=URL.createObjectURL(t.blob); urls.push(url);
  const div=document.createElement('div'); div.className='take';
  div.innerHTML=`<div class="row"><b>${esc(t.title)}</b><span class="hint">${esc(t.date)} · ${t.from+1}~${t.to+1}마디 · ♩${t.bpm}</span><span class="sp"></span>${withCompare?'<button class="sm" data-cmp>반주와 함께 듣기</button>':''}<a class="btn" download="${esc(t.title)}.${t.blob.type.includes('mp4')?'m4a':'webm'}" href="${url}">내려받기</a><button class="sm" data-del>삭제</button></div><canvas class="wave"></canvas><audio controls src="${url}"></audio>`;
  $('[data-del]',div).onclick=async()=>{if(confirm('이 녹음을 삭제할까요?')){await Store.del('takes',t.id);div.remove();}};
  const c=$('[data-cmp]',div);
  if(c) c.onclick=()=>{
    const au=$('audio',div); stopPlay();
    const keep={bpm:cur.bpm,from:cur.from,to:cur.to};
    const lead=player.start(cur.bars,cur.song.meter,t.from,Math.min(t.to,cur.bars.length-1),()=>({bpm:t.bpm,key:t.key,melody:play.melody,backing:true,metro:false,loop:false,countIn:set.countIn}),mark,()=>stopPlay());
    Object.assign(cur,keep); $('#play').textContent='⏹ 정지';
    au.currentTime=0; au.muted=true;
    au.play().then(()=>{au.pause();au.muted=false;setTimeout(()=>{if(player.playing)au.play();},Math.max(0,(lead-t.lead)*1000));});
  };
  setTimeout(()=>drawWave($('canvas',div),t.blob));
  return div;
}
async function renderTakes(){
  const box=$('#takes'); if(!box||!cur) return;
  const l=(await Store.all('takes')).filter(t=>t.songId===cur.song.id).reverse();
  box.replaceChildren(...l.map(t=>takeEl(t,true)));
  if(!l.length) box.innerHTML='<div class="empty">녹음이 없습니다. ● 녹음을 눌러 반주에 맞춰 불어 보세요.</div>';
}

/* ---------- 악보 편집 ---------- */
let ed=null; /* {song,bars,b,n,dirty} */
function newSong(){
  editSong({id:null,title:'새 악보',composer:'',genre:'내 악보',level:1,meter:4,bpm:90,mine:true,bars:[{chord:'C',notes:[]}]});
}
function editSong(s){
  const song={id:s.mine?s.id:null,title:s.mine||!s.id?s.title:s.title+' (내 편곡)',composer:s.composer||'',genre:s.genre||'내 악보',level:s.level||1,meter:s.meter,bpm:s.bpm,origin:s.mine?s.origin:s.id||null,mine:true};
  const bars=toBars(s);
  ed={song,bars,b:0,n:bars[0].notes.length-1,len:1,mode:'hole',oct:0,hist:[],last:null};
  go('edit');
}
function renderEdit(){
  if(!ed) return go('lib');
  const s=ed.song, v=$('#v-edit');
  v.innerHTML=`<div class="card"><h2>악보 편집</h2><div class="row">
    <label>곡명 <input type="text" id="et" value="${esc(s.title)}" maxlength="60"></label>
    <label>작곡 <input type="text" id="ec" value="${esc(s.composer)}" maxlength="60"></label></div>
   <div class="row"><label>박자 <select id="em">${[2,3,4].map(m=>`<option value="${m}" ${m===s.meter?'selected':''}>${m}/4</option>`).join('')}</select></label>
    <label>빠르기 <input type="number" id="eb" min="40" max="200" value="${s.bpm}" style="width:5rem"></label>
    <label>난이도 <select id="el">${[1,2,3].map(l=>`<option value="${l}" ${l===+s.level?'selected':''}>${LEVEL[l]}</option>`).join('')}</select></label></div>
   <div id="es"></div></div>
  <div class="card"><div class="tabs">${[['hole','하모니카 구멍'],['piano','건반'],['text','글자'],['num','숫자']].map(t=>`<button class="sm ${ed.mode===t[0]?'on':''}" data-mode="${t[0]}">${t[1]}</button>`).join('')}<span class="sp"></span><button class="sm" id="etab">${set.names==='hole'?'숫자보로 보기':'탭 악보로 보기'}</button></div>
   <div class="row delbar"><button data-a="undo">↩ 되돌리기</button><button data-a="del">⌫ 한 음 지우기</button><button data-a="clear">🗑 전체 삭제</button></div>
   <div id="einput">${inputHTML()}</div>
   <div class="row"><span class="hint">길이</span>${[[.25,'16분'],[.5,'8분'],[1,'4분'],[2,'2분'],[3,'점2분'],[4,'온']].map(l=>`<button class="sm" data-len="${l[0]}">${l[1]}</button>`).join('')}<button class="sm" data-a="dot">점</button></div>
   <div class="row"><button class="sm" data-a="up">옥타브 ▲</button><button class="sm" data-a="down">옥타브 ▼</button><button class="sm" data-a="sharp">♯</button><button class="sm" data-a="flat">♭</button></div>
   <div class="row"><button class="sm" data-a="bar">+ 마디</button><button class="sm" data-a="delbar">마디 삭제</button><button class="sm" data-a="allup">곡 전체 옥타브 ▲</button><button class="sm" data-a="alldown">곡 전체 옥타브 ▼</button><button class="sm pri" data-a="easy">연주하기 쉽게 맞추기</button></div>
   <div class="row"><label>이 마디 코드 <input type="text" id="ech" style="width:6rem" maxlength="9"></label><label>이 음표 가사 <input type="text" id="ely" style="width:8rem" maxlength="12"></label></div>
   <p class="hint">구멍·건반·숫자를 누르면 선택한 음표 뒤에 추가됩니다. 음표를 선택한 뒤 길이·옥타브를 바꿀 수 있습니다. 키보드 1~7, 0, ⌫, ← → 도 됩니다. 조를 바꾸려면 연습실의 '하모니카 조'를 고르세요(숫자보는 그대로, 소리 높이만 바뀝니다).</p>
   <div class="row"><button id="epv">▶ 미리듣기</button><span class="sp"></span><button id="ex">파일로 내보내기</button><button class="pri" id="esv">내 편곡으로 저장</button></div></div>`;
  $('#et').oninput=e=>s.title=e.target.value;
  $('#ec').oninput=e=>s.composer=e.target.value;
  $('#em').onchange=e=>{s.meter=+e.target.value;drawEd();};
  $('#eb').onchange=e=>{s.bpm=Math.min(200,Math.max(40,+e.target.value||90));e.target.value=s.bpm;};
  $('#el').onchange=e=>s.level=+e.target.value;
  bindInput();
  $$('[data-mode]',v).forEach(b=>b.onclick=()=>{ed.mode=b.dataset.mode;$$('[data-mode]',v).forEach(x=>x.classList.toggle('on',x===b));$('#einput').innerHTML=inputHTML();bindInput();});
  $('#etab').onclick=e=>{set.names=set.names==='hole'?'num':'hole';saveSet();e.target.textContent=set.names==='hole'?'숫자보로 보기':'탭 악보로 보기';drawEd();};
  $$('[data-len]',v).forEach(b=>b.onclick=()=>setLen(+b.dataset.len));
  $$('[data-a]',v).forEach(b=>b.onclick=()=>edit(b.dataset.a));
  $('#ech').onchange=e=>{const c=e.target.value.trim();if(!/^[A-G][#b]?m?7?(\/[A-G][#b]?m?7?)*$/.test(c))return toast('코드는 C, G7, Am, F/C 처럼 입력해 주세요');ed.bars[ed.b].chord=c;drawEd();};
  $('#ely').onchange=e=>{const n=ed.bars[ed.b].notes[ed.n];if(n){n.ly=e.target.value;drawEd();}};
  $('#epv').onclick=e=>{
    const btn=e.target;
    if(player.playing){player.stop();btn.textContent='▶ 미리듣기';$$('.n.now').forEach(x=>x.classList.remove('now'));return;}
    if(!ed.bars.some(b=>b.notes.length)) return toast('먼저 음표를 입력해 주세요');
    btn.textContent='⏹ 정지';
    player.start(ed.bars,s.meter,0,ed.bars.length-1,()=>({bpm:s.bpm,key:set.key,melody:true,backing:true,metro:false,loop:false,countIn:false}),
      x=>{$$('#v-edit .n.now').forEach(n=>n.classList.remove('now'));const el=$(`#es .n[data-b="${x.bar}"][data-n="${x.idx}"]`);if(el)el.classList.add('now');},()=>btn.textContent='▶ 미리듣기');
  };
  $('#esv').onclick=saveSong;
  $('#ex').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({app:'harmonica-atelier',song:{...s,bars:ed.bars}},null,1)],{type:'application/json'}));a.download=(s.title||'악보')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
  drawEd();
}
function inputHTML(){
  if(ed.mode==='hole') return `<div class="row"><label><input type="checkbox" id="elisten" ${ed.listen?'checked':''}> 소리만 듣기 (악보에 넣지 않음)</label></div>${Harp.html(set.key)}<div class="holes">${Core.HOLES.map((h,i)=>`<button class="hole ${i%2?'d':'b'}" data-hole="${i}"><b>${i+1}</b><span>${SOL[h[0]]}</span><i>${h[1]>0?'•'.repeat(h[1]):h[1]<0?'.'.repeat(-h[1]):'&nbsp;'}</i></button>`).join('')}</div><p class="hint">24홀 트레몰로 기준: 홀수 구멍은 불기, 짝수 구멍은 마시기. 점(•)은 높은 음, 아래점(.)은 낮은 음입니다. 옆으로 밀어 보세요.</p>`;
  if(ed.mode==='piano') return `<div class="row"><button class="sm" data-oct="-1">▼ 낮게</button><span class="hint">${['아주 낮은','낮은','가운데','높은','아주 높은'][ed.oct+2]} 도</span><button class="sm" data-oct="1">높게 ▲</button><button class="sm" data-d="0">쉼표</button></div>
    <div class="piano">${[1,2,3,4,5,6,7,8].map(d=>`<div class="wk"><button class="white" data-pk="${d}">${SOL[d===8?1:d]}${d===8?"'":''}</button>${[1,2,4,5,6].includes(d)?`<button class="black" data-pk="${d}" data-sharp="1" aria-label="${SOL[d]} 올림">♯</button>`:''}</div>`).join('')}</div>`;
  if(ed.mode==='text') return `<textarea id="etx" rows="6" spellcheck="false" placeholder="솔 미 미 | 파 레 레&#10;5 3 3 | 4 2 2&#10;G5 E5 E5:2">${esc(Core.toText(ed.bars.filter(b=>b.notes.length)))}</textarea><p class="hint">도레미, 숫자(1 3 5), 음이름(C5 E5) 중 편한 방식으로 띄어 쓰세요. 긴 음은 <b>솔:2</b>, 반 박은 <b>솔:0.5</b>, 쉼표는 <b>0</b>, 높은 음은 <b>도'</b>, 낮은 음은 <b>솔,</b>. 마디선 | 를 안 써도 박자에 맞춰 나뉩니다.</p><p class="hint" id="ebad"></p>`;
  return `<div class="pad">${[1,2,3,4,5,6,7,0].map(d=>`<button data-d="${d}">${d||'쉼'}</button>`).join('')}</div>`;
}
function bindInput(){
  const v=$('#einput');
  $$('[data-d]',v).forEach(b=>b.onclick=()=>addNote(+b.dataset.d));
  const press=(d,o,a=0)=>{if(!ed.listen)addNote(d,o,a);};
  $$('[data-hole]',v).forEach(b=>b.onclick=()=>{const h=Core.HOLES[+b.dataset.hole];Core.sound(Core.midi({d:h[0],o:h[1],a:0},set.key));press(h[0],h[1]);});
  if($('#elisten')){$('#elisten').onchange=e=>ed.listen=e.target.checked;Harp.bind(v,set.key,press);}
  $$('[data-pk]',v).forEach(b=>b.onclick=()=>{const d=+b.dataset.pk;const n={d:d===8?1:d,o:Math.max(-2,Math.min(2,ed.oct+(d===8?1:0))),a:b.dataset.sharp?1:0};Core.sound(Core.midi(n,set.key));addNote(n.d,n.o,n.a);});
  $$('[data-oct]',v).forEach(b=>b.onclick=()=>{ed.oct=Math.max(-2,Math.min(2,ed.oct+ +b.dataset.oct));v.innerHTML=inputHTML();bindInput();});
  const tx=$('#etx');
  if(tx) tx.oninput=()=>{
    const r=Core.parseText(tx.value,ed.song.meter,set.key);
    const lyr=ed.bars.flatMap(b=>b.notes).map(n=>n.ly);let k=0;
    const bars=r.bars.slice(0,400).map((notes,i)=>({chord:ed.bars[i]?ed.bars[i].chord:'C',notes:notes.map(n=>{const ly=lyr[k++];return ly?{...n,ly}:n;})}));
    ed.bars=bars.length?bars:[{chord:'C',notes:[]}];ed.b=ed.bars.length-1;ed.n=ed.bars[ed.b].notes.length-1;
    $('#ebad').textContent=r.bad.length?`알 수 없는 입력: ${r.bad.slice(0,8).join(' ')}`:'';drawEd();
  };
}
function syncText(){const tx=$('#etx');if(tx&&document.activeElement!==tx){tx.value=Core.toText(ed.bars.filter(b=>b.notes.length));$('#ebad').textContent='';}}
/* 바뀔 때마다 직전 상태를 쌓아 '되돌리기'에 쓴다 */
function track(){
  const now={bars:JSON.stringify(ed.bars),b:ed.b,n:ed.n};
  if(ed.last&&ed.last.bars!==now.bars){ed.hist.push(ed.last);if(ed.hist.length>100)ed.hist.shift();}
  ed.last=now;
}
function undo(){
  const p=ed.hist.pop(); if(!p) return toast('되돌릴 것이 없습니다');
  ed.bars=JSON.parse(p.bars);ed.b=p.b;ed.n=p.n;ed.last=p;drawEd();
}
function clearAll(){ed.bars=[{chord:'C',notes:[]}];ed.b=0;ed.n=-1;drawEd();}
function drawEd(){
  track();
  syncText();
  $('#es').innerHTML=scoreHTML(ed.bars,ed.song.meter);
  const all=ed.bars.flatMap(b=>b.notes).filter(n=>n.d), no=all.filter(n=>!Core.holeOf(n)).length, holes=all.map(Core.holeOf).filter(Boolean);
  $('#es').insertAdjacentHTML('beforeend',`<p class="hint">음 ${all.length}개 · 구멍 ${holes.length?Math.min(...holes)+'~'+Math.max(...holes):'-'} · 낼 수 없는 음 ${no}개</p>`);
  $(`#es .bar[data-bar="${ed.b}"]`).classList.add('sel');
  const el=$(`#es .n[data-b="${ed.b}"][data-n="${ed.n}"]`); if(el) el.classList.add('sel');
  const n=ed.bars[ed.b].notes[ed.n];
  $('#ech').value=ed.bars[ed.b].chord; $('#ely').value=n&&n.ly||'';
  $('#es').onclick=e=>{const nn=e.target.closest('.n'),b=e.target.closest('[data-bar]');if(!b)return;ed.b=+b.dataset.bar;ed.n=nn?+nn.dataset.n:ed.bars[ed.b].notes.length-1;drawEd();};
}
function addNote(d,o=0,a=0){
  const s=ed.song; let b=ed.bars[ed.b];
  /* 끝에서 입력하다 마디가 차면 다음 마디로 */
  if(ed.n===b.notes.length-1&&barLen(b)>=s.meter){
    if(ed.b===ed.bars.length-1) ed.bars.push({chord:b.chord.split('/').pop(),notes:[]});
    ed.b++; b=ed.bars[ed.b]; ed.n=b.notes.length-1;
  }
  b.notes.splice(++ed.n,0,{d,o:d?o:0,a:d?a:0,len:ed.len}); drawEd();
  if(a) toast('트레몰로 하모니카는 이 반음을 낼 수 없습니다(⚠ 표시)');
}
function setLen(l){ed.len=l;const n=ed.bars[ed.b].notes[ed.n];if(n)n.len=l;drawEd();}
function edit(a){
  const b=ed.bars[ed.b], n=b.notes[ed.n];
  if(a==='undo') return undo();
  if(a==='clear'){
    if(!ed.bars.some(x=>x.notes.length)) return toast('지울 음표가 없습니다');
    if(confirm('입력한 음표를 모두 지울까요? (되돌리기로 살릴 수 있습니다)')) clearAll();
    return;
  }
  if(a==='bar'){ed.bars.splice(++ed.b,0,{chord:b.chord.split('/').pop(),notes:[]});ed.n=-1;}
  else if(a==='delbar'){if(ed.bars.length>1){ed.bars.splice(ed.b,1);ed.b=Math.min(ed.b,ed.bars.length-1);}else{b.notes=[];}ed.n=ed.bars[ed.b].notes.length-1;}
  else if(a==='allup'||a==='alldown'){const k=a==='allup'?1:-1, all=ed.bars.flatMap(x=>x.notes).filter(x=>x.d);if(all.some(x=>Math.abs(x.o+k)>2))return toast('더 옮길 수 없습니다');all.forEach(x=>x.o+=k);}
  else if(a==='easy'){
    const all=ed.bars.flatMap(x=>x.notes);
    if(!all.some(x=>x.d)) return toast('먼저 음표를 입력해 주세요');
    const r=Core.easyShift(all);
    if(!r.k) return toast(r.bad?`더 쉬운 조가 없습니다. 낼 수 없는 음 ${r.bad}개`:'지금 조가 가장 연주하기 쉽습니다');
    ed.bars.forEach(x=>{x.notes=x.notes.map(y=>Core.shiftNote(y,r.k));x.chord=Core.shiftChord(x.chord,r.k);});
    toast(`${Math.abs(r.k)%12===0?'옥타브를':Math.abs(r.k)+'반음'} ${r.k>0?'올렸':'내렸'}습니다${r.bad?` · 낼 수 없는 음 ${r.bad}개`:' · 모든 음을 낼 수 있습니다'}`);
  }
  else if(!n) return toast('음표를 먼저 선택해 주세요');
  else if(a==='del'){b.notes.splice(ed.n,1);ed.n--;if(ed.n<0&&b.notes.length)ed.n=0;else if(ed.n<0&&ed.b>0&&ed.bars.length>1){ed.bars.splice(ed.b,1);ed.b--;ed.n=ed.bars[ed.b].notes.length-1;}}
  else if(a==='up')n.o=Math.min(2,n.o+1);
  else if(a==='down')n.o=Math.max(-2,n.o-1);
  else if(a==='sharp')n.a=n.a===1?0:1;
  else if(a==='flat')n.a=n.a===-1?0:-1;
  else if(a==='dot'){const dotted=[.375,.75,1.5,6].includes(n.len);n.len=dotted?n.len/1.5:n.len*1.5;}
  if((a==='sharp'||a==='flat')&&n&&n.a) toast('트레몰로 하모니카는 이 반음을 낼 수 없습니다(⚠ 표시)');
  drawEd();
}
document.addEventListener('keydown',e=>{
  if(view!=='edit'||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)||e.ctrlKey||e.metaKey) return;
  if(/^[0-7]$/.test(e.key)) addNote(+e.key);
  else if(e.key==='Backspace'){e.preventDefault();edit('del');}
  else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    e.preventDefault();const k=e.key==='ArrowLeft'?-1:1;
    if(ed.bars[ed.b].notes[ed.n+k]) ed.n+=k;
    else if(ed.bars[ed.b+k]){ed.b+=k;ed.n=k>0?0:ed.bars[ed.b].notes.length-1;}
    drawEd();
  }
});
function saveSong(){
  const s=ed.song;
  if(!s.title.trim()) return toast('곡명을 입력해 주세요');
  const bars=ed.bars.filter(b=>b.notes.length);
  if(!bars.length) return toast('음표를 입력해 주세요');
  const rec_={...s,id:s.id||'my-'+uid(),bars,date:today()};
  const next=[rec_].concat(mine.filter(x=>x.id!==rec_.id));
  try{LS.set('mine',next);}catch(e){return toast('저장 공간이 부족합니다');}
  mine=next; toast('저장했습니다'); openSong(rec_.id);
}
/* 가져온 파일은 형식을 확인한 값만 사용 */
function cleanSong(x){
  const num=(v,lo,hi,d)=>Number.isFinite(+v)?Math.min(hi,Math.max(lo,+v)):d;
  const str=(v,n)=>String(v??'').slice(0,n);
  if(!x||!Array.isArray(x.bars)||!x.bars.length) return null;
  return {id:'my-'+uid(),mine:true,date:today(),title:str(x.title,60)||'가져온 악보',composer:str(x.composer,60),genre:str(x.genre,20)||'내 악보',
    level:Math.round(num(x.level,1,3,1)),meter:Math.round(num(x.meter,2,4,4)),bpm:Math.round(num(x.bpm,40,200,90)),
    bars:x.bars.slice(0,400).map(b=>({chord:str(b&&b.chord,9)||'C',notes:(Array.isArray(b&&b.notes)?b.notes:[]).slice(0,32).map(n=>({d:Math.round(num(n&&n.d,0,7,0)),o:Math.round(num(n&&n.o,-2,2,0)),a:Math.round(num(n&&n.a,-1,1,0)),len:num(n&&n.len,.25,8,1),ly:str(n&&n.ly,12)}))}))};
}
$('#fJson').onchange=async e=>{
  const f=e.target.files[0]; e.target.value=''; if(!f) return;
  try{const s=cleanSong(JSON.parse(await f.text()).song); if(!s) throw 0; mine.unshift(s); LS.set('mine',mine); toast('악보를 가져왔습니다'); go(view);}
  catch(err){toast('박현애 하모니카 공방 악보 파일이 아닙니다');}
};

/* ---------- 내 서재 ---------- */
let shelfTab='fav', shelfSort='recent';
async function renderShelf(){
  const v=$('#v-shelf');
  const tabs=[['fav','저장한 곡'],['mine','내 편곡'],['takes','녹음 파일'],['audio','음원']];
  v.innerHTML=`<div class="tabs">${tabs.map(t=>`<button data-st="${t[0]}" class="${shelfTab===t[0]?'on':''}">${t[1]}</button>`).join('')}<span class="sp"></span>
    <select id="ss"><option value="recent">최근순</option><option value="name">이름순</option><option value="level">난이도순</option></select></div><div id="sb"></div>`;
  $('#ss').value=shelfSort; $('#ss').onchange=e=>{shelfSort=e.target.value;renderShelf();};
  $$('[data-st]',v).forEach(b=>b.onclick=()=>{shelfTab=b.dataset.st;renderShelf();});
  const box=$('#sb'), tab=shelfTab;
  const last=id=>{const r=recent.find(x=>x.id===id);return r?new Date(r.at).toLocaleDateString('ko-KR'):'';};
  const sort=l=>l.sort((a,b)=>shelfSort==='name'?a.title.localeCompare(b.title,'ko'):shelfSort==='level'?a.level-b.level:((recent.find(x=>x.id===b.id)||{}).at||0)-((recent.find(x=>x.id===a.id)||{}).at||0));
  const suggest=`<div class="grid">${SONGS.slice(0,3).map(songCard).join('')}</div>`;
  if(tab==='fav'){
    const l=sort(favs.map(songById).filter(Boolean));
    box.innerHTML=l.length?`<div class="grid">${l.map(songCard).join('')}</div>`:'<div class="empty">저장한 곡이 없습니다. ☆를 눌러 담아 보세요.</div>'+suggest;
    bindCards(box);
  }else if(tab==='mine'){
    const l=sort(mine.slice());
    box.innerHTML=l.length?l.map(s=>`<div class="card">${songCard(s)}<div class="row"><span class="hint">저장 ${esc(s.date||'')}${last(s.id)?' · 마지막 연습 '+last(s.id):''}</span><span class="sp"></span><button class="sm" data-ed="${esc(s.id)}">편집</button><button class="sm" data-rm="${esc(s.id)}">삭제</button></div></div>`).join(''):'<div class="empty">내 편곡이 없습니다.<br><br><button class="pri" data-go="new">새 악보 만들기</button></div>';
    bindCards(box);
    $$('[data-ed]',box).forEach(b=>b.onclick=()=>editSong(songById(b.dataset.ed)));
    $$('[data-rm]',box).forEach(b=>b.onclick=()=>{if(!confirm('이 편곡을 삭제할까요?'))return;mine=mine.filter(x=>x.id!==b.dataset.rm);LS.set('mine',mine);renderShelf();});
  }else if(tab==='takes'){
    const l=(await Store.all('takes')).reverse(); if(tab!==shelfTab) return;
    if(shelfSort==='name') l.sort((a,b)=>a.title.localeCompare(b.title,'ko'));
    box.replaceChildren(...l.map(t=>takeEl(t,false)));
    if(!l.length) box.innerHTML='<div class="empty">녹음이 없습니다. 연습실에서 녹음해 보세요.</div>';
  }else{
    const added=await Store.all('audio'), saved=await Store.get('kv','dir'); if(tab!==shelfTab) return;
    box.innerHTML=`<div class="card"><div class="row"><button class="pri" data-add>+ 음원 추가</button><button data-dir>📁 음원 폴더 선택</button>${saved&&!folderFiles.length?'<button id="rc">지난 폴더 다시 연결</button>':''}</div>
     <p class="hint">'음원 추가'한 파일은 이 기기의 앱 안에 복사되어 오프라인에서도 씁니다. '음원 폴더'는 복사하지 않고 그 자리에서 읽습니다. 어느 쪽도 인터넷에 올라가지 않습니다. 직접 만들었거나 사용 권리가 있는 음원만 넣어 주세요.</p></div>
     <div class="row"><input type="search" id="aq" placeholder="음원 검색 (초성 가능)" style="flex:1"></div>
     <div class="card"><h2>추가한 음원 ${added.length}개</h2>${added.map(a=>`<div class="row" data-an="${esc(a.name)}"><span>${esc(a.name)}</span><span class="sp"></span><button class="sm" data-rm="${esc(a.id)}">삭제</button></div>`).join('')||'<div class="empty">추가한 음원이 없습니다.</div>'}</div>
     <div class="card"><h2>폴더 음원 ${folderFiles.length}개</h2>${folderFiles.map(f=>`<div data-an="${esc(f.name)}">${esc(f.name)}</div>`).join('')||'<div class="empty">연결한 폴더가 없습니다.</div>'}</div>
     <p class="hint">음원은 연습실의 '내 음원으로 반주'에서 곡마다 골라 연결합니다.</p>`;
    $$('[data-rm]',box).forEach(b=>b.onclick=async()=>{if(!confirm('앱에 복사한 음원을 삭제할까요? (원본 파일은 그대로입니다)'))return;await Store.del('audio',b.dataset.rm);renderShelf();});
    if($('#rc')) $('#rc').onclick=reconnectDir;
    $('#aq').oninput=e=>$$('[data-an]',box).forEach(x=>x.hidden=!Core.match(x.dataset.an,e.target.value));
  }
}

/* ---------- 설정 ---------- */
function renderSet(){
  const chk=(k,t)=>`<div class="row"><label><input type="checkbox" data-s="${k}" ${set[k]?'checked':''}> ${t}</label></div>`;
  $('#v-set').innerHTML=`<div class="card"><h2>하모니카</h2><div class="row"><label>기본 하모니카 조 <select id="sk">${Object.keys(KEYS).map(k=>`<option ${k===set.key?'selected':''}>${k}</option>`).join('')}</select></label></div>
    <p class="hint">트레몰로(복음) 하모니카 기준입니다. 도·미·솔은 불기, 레·파·라·시는 마시기입니다.</p></div>
  <div class="card"><h2>화면</h2>${chk('big','큰 글씨')}${chk('contrast','고대비 화면')}${chk('breath','악보에 불기·마시기 표시')}${chk('countIn','연주 전 한 마디 예비박')}
    <div class="row"><label>악보 표기 <select id="sn"><option value="num">숫자보</option><option value="sol">계명</option><option value="hole">구멍 번호(탭 악보)</option></select></label></div></div>
  <div class="card"><h2>수록곡과 저작권</h2><p class="hint">수록곡은 전래 선율이거나 작곡자가 1962년 이전에 별세한 곡의 선율입니다. 번역 가사는 넣지 않았고, 반주는 앱이 직접 합성합니다. 판단 기준은 국내 기준이므로 해외에 서비스하기 전에는 나라별 확인이 필요합니다.</p></div>`;
  $('#sn').value=set.names;
  $('#sk').onchange=e=>{set.key=e.target.value;saveSet();};
  $('#sn').onchange=e=>{set.names=e.target.value;saveSet();};
  $$('[data-s]').forEach(c=>c.onchange=()=>{set[c.dataset.s]=c.checked;saveSet();});
}

const soundCheck=()=>player.playing&&Core.ctx().state!=='running'?'노트북 화면을 한 번 클릭한 뒤 다시 눌러 주세요':undefined;
/* 휴대폰 리모컨에서 온 악보 편집 */
function edPreview(){
  const all=ed.bars.map((b,i)=>b.notes.map((n,j)=>{const t=Core.toText([{notes:[n]}]);return i===ed.b&&j===ed.n?`[${t}]`:t;}).join(' '));
  const from=Math.max(0,Math.min(ed.b-6,all.length-8));
  return (from?'… ':'')+all.slice(from,from+8).join(' | ');
}
function remoteEdit(p){
  if(rec) return '녹음 중에는 악보를 편집할 수 없습니다';
  if(p.a==='new'){newSong();return;}
  if(!ed){if(p.a!=='note')return '먼저 음을 입력해 주세요';newSong();}
  if(view!=='edit') go('edit');
  if(p.a==='note'){
    const d=Math.round(+p.d),o=Math.round(+p.o)||0;
    if(d>=0&&d<=7&&Math.abs(o)<=2){ed.len=[.25,.5,1,2,3,4].includes(+p.len)?+p.len:1;addNote(d,o);}
  }
  else if(p.a==='del') edit('del');
  else if(p.a==='undo') undo();
  else if(p.a==='clear') clearAll();
  else if(p.a==='save'){
    if(!ed.bars.some(b=>b.notes.length)) return '먼저 음표를 입력해 주세요';
    saveSong(); return '노트북에 내 편곡으로 저장했습니다';
  }
}
window.App={
  toast, songs:allSongs,
  state:()=>({eq:EQ.get(),ed:ed?{title:ed.song.title,count:ed.bars.reduce((c,b)=>c+b.notes.length,0),text:edPreview()}:null,title:cur?cur.song.title:'',id:cur?cur.song.id:'',playing:player.playing,rec:!!rec,bpm:cur?cur.bpm:0,key:set.key,keys:Object.keys(KEYS),from:cur?cur.from:0,to:cur?cur.to:0,bars:cur?cur.bars.length:0,...play,queue:queued().map(s=>({id:s.id,t:s.title}))}),
  async cmd(p){
    if(p.t==='qadd'){qAdd(p.id);return;}
    if(p.t==='qdel'){const i=+p.i;if(queued()[i]?.id===p.id)qDel(i);return;}
    if(p.t==='qclear'){queue=[];saveQueue();return;}
    if(p.t==='qplay'||p.t==='next'){const i=p.t==='next'?0:+p.i;if(p.t==='qplay'&&queued()[i]?.id!==p.id)return;const w=qPlay(i);if(w)return w;return soundCheck();}
    if(p.t==='open'){if(rec)return '녹음 중에는 곡을 바꿀 수 없습니다';if(songById(p.id))openSong(p.id);return;}
    if(p.t==='ed') return remoteEdit(p);
    if(p.t==='eq') return EQ.setAll(p.vals,p.on);
    if(!cur) return '먼저 곡을 골라 주세요';
    if(view!=='play'){view='';go('play');}
    const click=s=>{const el=$(s);if(el)el.click();};
    if(p.t==='toggle'){click('#play');return soundCheck();}
    else if(p.t==='rec'){
      if(rec){stopRec();return '녹음을 끝냈습니다. 노트북의 녹음 비교에 저장됩니다';}
      await startRec(); return rec?soundCheck():'녹음을 시작하지 못했습니다. 노트북의 마이크 허용을 확인해 주세요';
    }
    else if(p.t==='flag'&&['melody','backing','metro','loop'].includes(p.k)){if(play[p.k]!==!!p.v)click(`[data-t="${p.k}"]`);}
    else if(p.t==='bpm'){const v=Math.round(Math.min(200,Math.max(40,+p.v||cur.bpm)));cur.bpm=v;const el=$('#bpm');if(el){el.value=v;$('#bpmv').textContent=v;}}
    else if(p.t==='key'&&Object.hasOwn(KEYS,p.v)){set.key=p.v;saveSet();const el=$('#key');if(el)el.value=p.v;}
    else if(p.t==='range'){const n=cur.bars.length, c=v=>Math.min(n-1,Math.max(0,Math.round(+v)||0));cur.from=c(p.from);cur.to=Math.max(cur.from,c(p.to));stopPlay();const a=$('#from'),b=$('#to');if(a){a.value=cur.from;b.value=cur.to;markLoop();}}
  }
};
applySet(); go('home');
const linked=/^#song=(\w+)$/.exec(location.hash);
if(linked){history.replaceState(null,'',location.pathname);openSong(linked[1]);}
if('serviceWorker' in navigator&&location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
