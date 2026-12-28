/* 악보 해석·저장소·소리. 화면 코드는 app.js */
(function(){
const SEMI=[0,0,2,4,5,7,9,11];
const KEYS={G:67,'A♭':68,A:69,'B♭':70,B:71,C:72,'D♭':73,D:74,'E♭':75,E:76,F:77,'F♯':78};
const CHORD_ROOT={C:0,D:2,E:4,F:5,G:7,A:9,B:11};

function parseNote(t){
  const m=/^([#b]?)([0-7])([',]*)(_{0,2})(\.?)(-*)$/.exec(t);
  if(!m) return null;
  const n={d:+m[2],o:(m[3].split("'").length-1)-(m[3].split(',').length-1),a:m[1]==='#'?1:m[1]==='b'?-1:0,len:[1,.5,.25][m[4].length]};
  if(m[5]) n.len*=1.5;
  n.len+=m[6].length;
  return n;
}
function toBars(song){
  if(song.bars) return JSON.parse(JSON.stringify(song.bars));
  const ch=(song.chords||'').split(/\s+/);
  return song.notes.split('|').map((b,i)=>({chord:ch[i]||'C',notes:b.trim().split(/\s+/).map(parseNote).filter(Boolean)}));
}
const barLen=b=>b.notes.reduce((s,n)=>s+n.len,0);
/* 트레몰로: 도·미·솔은 불기, 레·파·라·시는 마시기. 반음은 그 조의 하모니카로 낼 수 없음 */
const breath=n=>n.d===0?'':n.a?'x':[1,3,5].includes(n.d)?'b':'d';
const midi=(n,key)=>KEYS[key]+SEMI[n.d]+n.a+12*n.o;
function chordTones(name,key){
  const m=/^([A-G])([#b]?)(m?)(7?)$/.exec(name.trim()); if(!m) return null;
  const root=48+((CHORD_ROOT[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0)+KEYS[key]-72)%12+12)%12;
  const t=[0,m[3]?3:4,7]; if(m[4]) t.push(10);
  return {bass:root-12,tones:t.map(x=>root+x)};
}
/* 마디 범위를 박 단위 사건 목록으로 */
function buildEvents(bars,meter,from,to){
  const ev=[]; let at=0;
  for(let i=from;i<=to;i++){
    const b=bars[i], len=barLen(b)||meter; let p=at;
    b.notes.forEach((n,j)=>{ev.push({t:p,type:'note',n,bar:i,idx:j});p+=n.len;});
    const pickup=i===0&&len<meter;
    const chords=b.chord.split('/');
    for(let beat=0;!pickup&&beat<Math.min(meter,Math.ceil(len));beat++){
      const c=chords[Math.floor(beat/meter*chords.length)];
      const strong=beat===0||(meter===4&&beat===2);
      ev.push({t:at+beat,type:strong?'bass':'chord',c});
    }
    for(let beat=0;beat<len;beat++) ev.push({t:at+beat,type:'click',acc:!pickup&&beat===0});
    at+=len;
  }
  ev.sort((a,b)=>a.t-b.t);
  return {ev,total:at};
}

let ac;
function ctx(){ if(!ac) ac=new (window.AudioContext||window.webkitAudioContext)(); if(ac.state!=='running') ac.resume(); return ac; }
const freq=m=>440*Math.pow(2,(m-69)/12);
function tone(bus,m,t,dur,type,vol,detune,cut){
  const a=ac, g=a.createGain(), f=a.createBiquadFilter();
  f.type='lowpass'; f.frequency.value=cut;
  g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(vol,t+.025);
  g.gain.setValueAtTime(vol,t+Math.max(.03,dur-.06)); g.gain.linearRampToValueAtTime(0,t+dur);
  f.connect(g); g.connect(bus);
  detune.forEach(d=>{const o=a.createOscillator();o.type=type;o.frequency.value=freq(m);o.detune.value=d;o.connect(f);o.start(t);o.stop(t+dur+.02);});
}

/* opts(): {bpm,key,melody,backing,metro,loop,countIn} — 재생 중에 바뀌면 바로 반영 */
function Player(){
  let timer,raf,bus,data,opts,aBeat,aTime,bpm,i,cycle,onNote,onEnd,meter,cur;
  const beatAt=t=>aBeat+(t-aTime)*bpm/60;
  const timeOf=b=>aTime+(b-aBeat)*60/bpm;
  function tick(){
    const o=opts(), now=ac.currentTime;
    if(o.bpm!==bpm){aBeat=beatAt(now);aTime=now;bpm=o.bpm;}
    for(;;){
      if(i>=data.ev.length){
        if(o.loop){i=0;cycle+=data.total;continue;}
        if(beatAt(now)>=cycle+data.total+.3){stop();onEnd&&onEnd();}
        return;
      }
      const e=data.ev[i], beat=cycle+e.t, t=timeOf(beat);
      if(t>now+.2) return;
      i++;
      if(t<now-.05) continue;
      const sec=60/bpm;
      if(e.type==='note'){
        cur.push({t,e});
        if(o.melody&&e.n.d) tone(bus,midi(e.n,o.key),t,e.n.len*sec*.96,'sawtooth',.09,[-8,8],3200);
      }else if(e.type==='click'){
        if(o.metro) tone(bus,e.acc?96:89,t,.07,'square',.12,[0],6000);
      }else if(o.backing){
        const c=chordTones(e.c,o.key); if(!c) continue;
        if(e.type==='bass') tone(bus,c.bass,t,sec*.9,'triangle',.28,[0],900);
        else c.tones.forEach(m=>tone(bus,m,t,sec*.55,'triangle',.07,[0],2000));
      }
    }
  }
  function frame(){
    while(cur.length&&cur[0].t<=ac.currentTime){const x=cur.shift();onNote&&onNote(x.e);}
    raf=requestAnimationFrame(frame);
  }
  function stop(){clearInterval(timer);cancelAnimationFrame(raf);timer=0;if(bus){bus.disconnect();bus=null;}}
  return {
    get playing(){return !!timer;},
    start(bars,m,from,to,getOpts,cbNote,cbEnd){
      stop(); ctx(); meter=m; data=buildEvents(bars,m,from,to); opts=getOpts; onNote=cbNote; onEnd=cbEnd;
      bus=ac.createGain(); bus.connect(window.EQ?EQ.input(ac):ac.destination);
      bpm=opts().bpm; i=0; cycle=0; cur=[];
      aBeat=0; aTime=ac.currentTime+.12;
      if(opts().countIn){ for(let k=0;k<meter;k++) tone(bus,k?89:96,aTime+k*60/bpm,.07,'square',.15,[0],6000); aTime+=meter*60/bpm; }
      timer=setInterval(tick,25); tick(); raf=requestAnimationFrame(frame);
      return aTime-ac.currentTime; /* 첫 박까지 남은 초 */
    },
    stop
  };
}

/* IndexedDB: 녹음·음원 파일·폴더 핸들 */
let dbp;
function db(){
  return dbp||(dbp=new Promise((ok,no)=>{const r=indexedDB.open('harmonica-atelier',1);
    r.onupgradeneeded=()=>{r.result.createObjectStore('takes',{keyPath:'id'});r.result.createObjectStore('audio',{keyPath:'id'});r.result.createObjectStore('kv');};
    r.onsuccess=()=>ok(r.result); r.onerror=()=>no(r.error);}));
}
async function idb(store,mode,fn){const d=await db();return new Promise((ok,no)=>{const tx=d.transaction(store,mode),q=fn(tx.objectStore(store));tx.oncomplete=()=>ok(q&&q.result);tx.onerror=tx.onabort=()=>no(tx.error);});}
const Store={
  all:s=>idb(s,'readonly',o=>o.getAll()),
  put:(s,v,k)=>idb(s,'readwrite',o=>o.put(v,k)),
  get:(s,k)=>idb(s,'readonly',o=>o.get(k)),
  del:(s,k)=>idb(s,'readwrite',o=>o.delete(k))
};
const LS={
  get(k,d){try{const v=JSON.parse(localStorage.getItem('ha.'+k));return v??d;}catch(e){return d;}},
  set(k,v){localStorage.setItem('ha.'+k,JSON.stringify(v));}
};
/* 검색: 띄어쓰기 무시. 초성만 입력하면(ㅂㅉ) 초성끼리 비교 */
const CHO='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const flat=s=>String(s||'').toLowerCase().replace(/\s+/g,'');
const cho=s=>flat(s).replace(/[가-힣]/g,c=>CHO[Math.floor((c.charCodeAt(0)-0xAC00)/588)]);
function match(text,q){q=flat(q);if(!q)return true;return /^[ㄱ-ㅎ]+$/.test(q)?cho(text).includes(q):flat(text).includes(q);}
/* 24홀 트레몰로 배열: 구멍 1~24의 [계이름, 옥타브]. 홀수 불기, 짝수 마시기 */
const HOLES=[[5,-2],[2,-1],[1,-1],[4,-1],[3,-1],[6,-1],[5,-1],[7,-1],[1,0],[2,0],[3,0],[4,0],[5,0],[6,0],[1,1],[7,0],[3,1],[2,1],[5,1],[4,1],[1,2],[6,1],[3,2],[7,1]];
const holeOf=n=>n.a||!n.d?0:HOLES.findIndex(h=>h[0]===n.d&&h[1]===n.o)+1;
const SOLS=['도','레','미','파','솔','라','시'], LETTER={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
/* 으뜸음(do, o=0)에서 반음 몇 개인지 → 음표. 반음은 ♯(시♭만 ♭) */
function fromSemi(s,len){const o=Math.floor(s/12),r=s-12*o,m=[[1,0],[1,1],[2,0],[2,1],[3,0],[4,0],[4,1],[5,0],[5,1],[6,0],[7,-1],[7,0]][r];return {d:m[0],a:m[1],o,len};}
const semiOf=n=>SEMI[n.d]+n.a+12*n.o;
/* 글자 입력: 도레미 / 숫자보 / C4 E4, 길이는 :박 (예 솔:2), 옥타브는 ' , , 마디는 | */
function parseText(text,meter,key){
  const bars=[],bad=[];let cur=[],len=0;
  const close=()=>{if(cur.length){bars.push(cur);cur=[];len=0;}};
  for(const tok of String(text).replace(/\|/g,' | ').split(/\s+/).filter(Boolean)){
    if(tok==='|'){close();continue;}
    const m=/^(도|레|미|파|솔|라|시|쉼|R|r|[0-7]|[A-G])([#♯b♭]?)([1-7])?(['’,]*)(_{0,2})(\.?)(-*)(?::(\d+(?:\.\d+)?))?$/.exec(tok);
    if(!m||(m[3]&&!/^[A-G]$/.test(m[1]))){bad.push(tok);continue;}
    let l=[1,.5,.25][m[5].length];if(m[6])l*=1.5;l+=m[7].length;if(m[8])l=+m[8];
    if(!(l>=.25&&l<=8)){bad.push(tok);continue;}
    const a=/[#♯]/.test(m[2])?1:m[2]?-1:0, oct=(m[4].match(/['’]/g)||[]).length-(m[4].match(/,/g)||[]).length;
    let n;
    if(/^[A-G]$/.test(m[1])) n=fromSemi(12*((m[3]?+m[3]:5)+1+oct)+LETTER[m[1]]+a-KEYS[key],l);
    else{const d=/^[0-7]$/.test(m[1])?+m[1]:SOLS.indexOf(m[1])+1;n={d,o:d?oct:0,a:d?a:0,len:l};}
    if(Math.abs(n.o)>2){bad.push(tok);continue;}
    cur.push(n);len+=l;if(len>=meter)close();
  }
  close();return {bars,bad};
}
function toText(bars){
  return bars.map(b=>b.notes.map(n=>(n.d?(n.a>0?n.d+'#':n.a<0?n.d+'b':n.d):'0')+(n.o>0?"'".repeat(n.o):','.repeat(-n.o))+(n.len===1?'':':'+n.len)).join(' ')).join(' |\n');
}
/* 낼 수 있는 음이 가장 많아지는 가장 작은 이동(반음 수). 가운데 음역을 우선 */
function easyShift(notes){
  const list=notes.filter(n=>n.d);let best=null;
  for(let k=-24;k<=24;k++){
    const moved=list.map(n=>fromSemi(semiOf(n)+k,n.len));
    const bad=moved.filter(n=>!holeOf(n)).length, far=moved.filter(n=>{const h=holeOf(n);return h&&(h<3||h>20);}).length;
    const score=bad*10000+far*20+Math.abs(k);
    if(!best||score<best.score) best={k,bad,score};
  }
  return best;
}
const shiftNote=(n,k)=>n.d?Object.assign({},n,fromSemi(semiOf(n)+k,n.len)):n;
const CNAMES=['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
const shiftChord=(c,k)=>c.replace(/([A-G])([#b]?)/g,(_,r,a)=>CNAMES[((LETTER[r]+(a==='#'?1:a==='b'?-1:0)+k)%12+12)%12]);
/* 음 하나 들려주기 (트레몰로 음색) */
function sound(m,dur=.7){const a=ctx(),g=a.createGain();g.connect(window.EQ?EQ.input(a):a.destination);tone(g,m,a.currentTime+.01,dur,'sawtooth',.11,[-8,8],3200);setTimeout(()=>g.disconnect(),(dur+.3)*1000);}
window.Core={sound,HOLES,holeOf,parseText,toText,easyShift,shiftNote,shiftChord,match,KEYS,parseNote,toBars,barLen,breath,midi,buildEvents,Player,Store,LS,ctx};
})();
