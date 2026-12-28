/* 실제 모양의 24홀 트레몰로 하모니카 그림. 누르면 소리, onPress(계이름, 옥타브) */
window.Harp=(function(){
const SOL=['','도','레','미','파','솔','라','시'], NAME=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
function html(key){
  return `<div class="harp-scroll"><div class="harp">${Core.HOLES.map((h,i)=>{
    const m=Core.midi({d:h[0],o:h[1],a:0},key), odd=i%2===0;
    const label=`<span class="hn ${odd?'b':'d'}"><i>${h[1]>0?'•'.repeat(h[1]):'&nbsp;'}</i><b>${SOL[h[0]]}</b><i>${h[1]<0?'•'.repeat(-h[1]):'&nbsp;'}</i><small>${NAME[m%12]}${Math.floor(m/12)-1}</small></span>`;
    return `<button type="button" class="hc" data-h="${i}" aria-label="${i+1}번 구멍 ${SOL[h[0]]} ${odd?'불기':'마시기'}"><span class="top">${odd?label:''}</span><span class="cover">${i+1}</span><span class="comb"><em></em><em></em></span><span class="base"></span><span class="bot">${odd?'':label}</span></button>`;
  }).join('')}</div></div><p class="hint">위 글자(황금색)는 <b>불기</b>, 아래 글자(파란색)는 <b>마시기</b>입니다. 점은 높거나 낮은 음입니다. 좁은 화면에서는 옆으로 밀어 보세요.</p>`;
}
function bind(root,key,onPress){
  const sc=root.querySelector('.harp-scroll');
  if(sc&&sc.scrollWidth>sc.clientWidth) sc.scrollLeft=sc.scrollWidth*8.5/24-sc.clientWidth/2;
  root.querySelectorAll('.hc').forEach(b=>b.onclick=()=>{
    const h=Core.HOLES[+b.dataset.h];
    Core.sound(Core.midi({d:h[0],o:h[1],a:0},key));
    b.classList.add('hit');setTimeout(()=>b.classList.remove('hit'),350);
    onPress&&onPress(h[0],h[1]);
  });
}
return {html,bind};
})();
