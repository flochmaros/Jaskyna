/* Ušiak, netopier Jaskyne: tmavá silueta so svietiacimi očami, bez tváričky. Nálada je atribút data-m,
   sila série data-l (0 až 4: postupne sa rozžiaria uši, krídla, znak na hrudi a kruh za ním).
   CSS plynulo posúva časti, reakcie idú cez WAAPI na vnorených skupinách, aby sa nebili s náladou.
   Bat.mount(el) Bat.set(mood,level) Bat.react(kind) Bat.svg(mood) Bat.icon(mood) Bat.level(dni) */
(function(){
'use strict';
const MOODS=['spi','caka','rad','super','nervozny'];
const ok=m=>MOODS.includes(m)?m:'caka';
const still=matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- farby odvodené z palety appky ---------- */
const FALL={ivory:'#D9A27A',onacc:'#080504',gold:'#D9733F','gold-lo':'#6B3A20',ember:'#B9483A'};
const rgb=s=>{s=s.trim();
  if(s[0]==='#'){if(s.length===4)s='#'+[...s.slice(1)].map(c=>c+c).join('');return [1,3,5].map(i=>parseInt(s.slice(i,i+2),16))}
  const m=s.match(/[\d.]+/g);return m&&m.length>2?m.slice(0,3).map(Number):null};
const mix=(a,b,t)=>a.map((x,i)=>Math.round(x+(b[i]-x)*t));
const lum=c=>c[0]*.299+c[1]*.587+c[2]*.114;
const style=document.createElement('style'),colors=document.createElement('style');
let last='';
function paint(){
  const cs=getComputedStyle(document.documentElement),c={};
  for(const k in FALL)c[k]=rgb(cs.getPropertyValue('--'+k))||rgb(FALL[k]);
  const night=lum(c.ivory)>lum(c.onacc),amber=[255,190,92],dark=night?mix(c['gold-lo'],c.gold,.2):mix(c.ivory,c.gold,.18);
  const v={
    body:dark,
    wing:night?mix(dark,c.onacc,.32):mix(dark,c.gold,.3),
    line:night?mix(dark,c.gold,.45):mix(dark,amber,.3),
    glow:night?mix(c.gold,amber,.55):mix(amber,c.gold,.12),
    eye:night?mix(amber,[255,244,228],.35):amber,
    warn:night?[240,96,62]:[255,122,84]
  };
  const css=':root{'+Object.keys(v).map(k=>`--bat-${k}:rgb(${v[k].join(',')})`).join(';')+'}';
  if(css!==last)colors.textContent=last=css;
}

/* ---------- kresba, viewBox 0 0 120 120 ---------- */
const two=s=>`<g transform="matrix(-1 0 0 1 120 0)">${s}</g><g>${s}</g>`;
const EAR='<g class="b-ear"><g class="b-tw"><path class="b-body" d="M63 37C68 25 74 13 81 4C88 17 89 33 81 47L66 50Z"/><path class="b-in" d="M72 37C75 28 78 21 81 15C84 24 83 33 79 41Z"/></g></g>';
const WING='<g class="b-wing"><g class="b-flap"><path class="b-mem" d="M68 64C77 52 88 39 105 29C107 44 112 57 119 71C109 67 102 69 98 80C91 75 84 78 81 89C78 85 74 83 69 84Z"/><path class="b-bone" d="M105 30C104 47 101 63 98 79M104 31C95 48 87 67 81 87M103 31C92 41 80 54 70 66"/></g></g>';
const CLOAK='<g class="b-cloak"><path class="b-mem" d="M59 59C73 57 85 62 88 73C91 88 81 103 66 116C64 110 62 106 59 103Z"/><path class="b-bone" d="M85 69C83 85 76 100 67 113M74 63C74 80 70 96 64 108"/></g>';
const EYE='<g transform="translate(70.500 47.500) rotate(-17)"><path class="b-eye b-open" d="M-7.200 1C-4 -4.600 3.500 -5 7.600 -1.600C5 3.600 -2.500 4.800 -7.200 1Z"/><path class="b-shut" d="M-6.500 0Q0 3.600 7 -1"/></g>';
const draw=(m,live,l=0)=>`<svg class="bat${live?' bat-live':''}" data-m="${m}" data-l="${l}" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">`+
'<g class="b-halo"><circle cx="60" cy="62" r="55"/><circle cx="60" cy="62" r="55" class="b-dots"/></g>'+
'<path class="b-branch" d="M28 5C48 3 72 7 94 4"/>'+
'<g class="b-react"><g class="b-pose"><g class="b-breath">'+
two(WING)+
'<path class="b-body" d="M60 54C71 54 77 61 77 72C77 86 69 98 63 105L60 113L57 105C51 98 43 86 43 72C43 61 49 54 60 54Z"/>'+
two(CLOAK)+
'<path class="b-sig" d="M60.500 70C66 76 68 80 66.500 85.500C65.500 89 63 91 60 91C57 91 54.500 89 53.500 85.500C52.500 82 54 79.500 56 77.500C56.500 79.500 57.500 80.500 58.500 80.500C58 76.500 59 73 60.500 70Z"/>'+
'<g class="b-head">'+two(EAR)+'<path class="b-body" d="M60 31C71 31 81 36 83 45C81 55 71 63 60 69C49 63 39 55 37 45C39 36 49 31 60 31Z"/>'+
'<g class="b-eyes"><g class="b-blink">'+two(EYE)+'</g></g></g>'+
'</g></g></g></svg>';

const on=(sel,...m)=>m.map(x=>`.bat[data-m="${x}"] ${sel}`).join(',');
style.textContent=`
.bat{display:block;width:100%;height:100%;overflow:visible;pointer-events:none}
.bat *{transition:transform .6s cubic-bezier(.3,.9,.3,1),opacity .35s,fill 1.2s,stroke 1.2s}
.bat path{stroke-linecap:round;stroke-linejoin:round}
.bat .b-body{fill:var(--bat-body)} .bat .b-mem{fill:var(--bat-wing)} .bat .b-in{fill:var(--bat-line);opacity:.55}
.bat .b-bone{fill:none;stroke:var(--bat-line);stroke-width:1.4;opacity:.75}
.bat .b-eye{fill:var(--bat-eye);filter:drop-shadow(0 0 2.500px var(--bat-glow))}
.bat .b-shut{fill:none;stroke:var(--bat-eye);stroke-width:2;opacity:0}
.bat .b-sig{fill:var(--bat-glow);opacity:0}
.bat .b-halo{fill:none;stroke:var(--bat-glow);stroke-width:.8;opacity:0} .bat .b-dots{stroke-width:3;stroke-dasharray:.1 28.700}
.bat .b-branch{fill:none;stroke:var(--bat-line);stroke-width:2.400;opacity:0;transform:translateY(-6px)}
.bat .b-react,.bat .b-pose,.bat .b-halo{transform-origin:60px 62px}
.bat .b-breath{transform-origin:60px 100px}
.bat .b-head{transform-origin:60px 60px} .bat .b-eyes,.bat .b-blink{transform-origin:60px 47px}
.bat .b-ear,.bat .b-tw{transform-origin:72px 46px}
.bat .b-wing,.bat .b-flap{transform-origin:70px 70px}
.bat .b-wing{transform:rotate(58deg) scale(.5);opacity:0}
.bat .b-cloak{transform-origin:62px 60px}
.bat .b-open{transform-origin:0 0}
${on('.b-head','caka')}{transform:rotate(-7deg)}
${on('.b-eyes','caka')}{transform:translate(-1.500px,-1px) scaleY(.82)}
${on('.b-wing','rad')}{transform:rotate(30deg) scale(.74);opacity:1}
${on('.b-wing','super')}{transform:none;opacity:1}
${on('.b-cloak','rad','super')}{transform:scaleX(.45);opacity:0}
${on('.b-open','super')}{transform:scale(1.16)}
${on('.b-ear','nervozny')}{transform:rotate(26deg) scale(.94)}
${on('.b-head','nervozny')}{transform:translateY(4px)}
${on('.b-open','nervozny')}{transform:scale(1,.62);fill:var(--bat-warn)}
${on('.b-pose','spi')}{transform:translateY(-2px) rotate(180deg) scale(.96)}
${on('.b-open','spi')}{opacity:0;transform:scaleY(.15)}
${on('.b-shut','spi')}{opacity:.8}
${on('.b-branch','spi')}{opacity:1;transform:none}
.bat[data-m="spi"].b-peek .b-open{opacity:1;transform:none}
.bat[data-m="spi"].b-peek .b-shut{opacity:0}
.bat:not([data-l="0"]) .b-in{fill:var(--bat-glow);opacity:.8}
.bat:is([data-l="2"],[data-l="3"],[data-l="4"]) .b-bone{stroke:var(--bat-glow);opacity:.85}
.bat:is([data-l="3"],[data-l="4"]):not([data-m="caka"],[data-m="nervozny"],[data-m="spi"]) .b-sig{opacity:1}
.bat[data-l="4"] .b-halo{opacity:.7}
.bat-live .b-breath{animation:bat-breath 3.8s ease-in-out infinite alternate}
.bat-live .b-blink{animation:bat-blink 6.1s linear infinite}
.bat-live .b-tw{animation:bat-ear 9.7s ease-in-out infinite}
.bat-live [transform]>.b-ear .b-tw{animation-duration:13.1s;animation-delay:-5s}
.bat-live .b-dots{animation:bat-spin 90s linear infinite;transform-origin:60px 62px}
@keyframes bat-breath{from{transform:none}to{transform:scale(1.01,1.02)}}
@keyframes bat-blink{0%,95%,100%{transform:none}97%,97.800%{transform:scaleY(.06)}}
@keyframes bat-ear{0%,92%,100%{transform:none}94%{transform:rotate(8deg)}96%{transform:rotate(-3deg)}}
@keyframes bat-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.bat,.bat *{animation:none!important;transition:none!important}}
`;
document.head.append(colors,style);
paint();
// appka mení paletu cez style na <html>
new MutationObserver(paint).observe(document.documentElement,{attributes:true,attributeFilter:['style','class']});

/* ---------- živé kusy ---------- */
let mood='caka',lv=0,bats=[];
const level=n=>n>=100?4:n>=30?3:n>=7?2:n>=3?1:0;
const alive=()=>bats=bats.filter(b=>b.svg.isConnected);
const show=b=>{b.svg.setAttribute('data-m',b.face||mood);b.svg.setAttribute('data-l',lv)};
function mount(el){
  if(!el)return;
  bats=bats.filter(b=>{if(b.el===el)stop(b);return b.el!==el});
  el.innerHTML=draw(mood,true,lv);
  const svg=el.firstElementChild;
  bats.push({el,svg,body:svg.querySelector('.b-react'),flaps:[...svg.querySelectorAll('.b-flap')],run:[],kind:'',face:''});
}
function set(m,l){mood=ok(m);if(l!=null)lv=l;alive().forEach(show)}

/* snímky: [čas 0-1, x, y, otočenie, scaleX, scaleY]; vždy rovnaký tvar, aby prechod nikdy neskákal */
const MOVES={
  task:{ms:620,face:'rad',flap:2,k:[[.16,0,4,0,1.07,.9],[.45,0,-15,-4,.96,1.06],[.74,0,2,0,1.05,.94],[1,0,0,0,1,1]]},
  poke:{ms:760,face:'rad',flap:1,k:[[.14,0,1,-6,1.03,.97],[.3,0,-2,6,.98,1.03],[.46,0,1,-5,1.03,.97],[.62,0,-1,4,.99,1.02],[.8,0,0,-2,1,1],[1,0,0,0,1,1]]},
  streak:{ms:1250,face:'super',flap:4,k:[[.12,0,5,0,1.06,.9],[.34,0,-13,0,-1,1.03],[.56,0,-15,0,1,1.03],[.7,0,-12,7,1,1],[.86,0,2,-2,1.04,.95],[1,0,0,0,1,1]]},
  all:{ms:2300,face:'super',flap:9,k:[[.09,0,6,0,1.07,.88],[.24,-30,-14,-16,.94,.96],[.4,-26,-42,6,.88,.9],[.54,6,-54,16,.86,.88],[.69,34,-38,20,.9,.92],[.82,24,-8,-8,.98,.98],[.93,0,3,0,1.05,.94],[1,0,0,0,1,1]]}
};
const RANK={poke:0,task:1,streak:2,all:3};
const tf=(x,y,r,sx,sy)=>`translate(${x}px,${y}px) rotate(${r}deg) scale(${sx},${sy})`;
// kde je postavička práve teraz, rozložené späť na posun, otočenie a mierku
function now(g){
  const t=getComputedStyle(g).transform;
  if(!t||t==='none')return [0,0,0,1,1];
  const [a,b,c,d,e,f]=t.match(/-?[\d.]+(?:e-?\d+)?/g).map(Number),r=Math.atan2(-c,d);
  return [e,f,r*180/Math.PI,a*Math.cos(r)+b*Math.sin(r),Math.hypot(c,d)].map(v=>+v.toFixed(4));
}
function stop(b){b.run.forEach(a=>{a.onfinish=null;a.cancel()});b.run=[];b.kind='';b.face='';b.svg.classList.remove('b-peek')}
function react(kind){
  const mv=MOVES[kind];
  if(!mv||still.matches||document.hidden)return;
  alive().forEach(b=>{
    if(b.kind&&RANK[kind]<RANK[b.kind])return;      // drobnosť nepreruší oslavu
    if(!b.body.animate)return;
    const from=now(b.body),wing=now(b.flaps[0])[2];
    stop(b);
    b.kind=kind;
    const sleepy=mood==='spi'&&RANK[kind]<2;         // zo spánku ho zobudí len séria alebo celý deň
    b.face=sleepy?'':mood==='super'&&kind==='task'?'super':mv.face;
    b.svg.classList.toggle('b-peek',sleepy);
    show(b);
    const main=b.body.animate([{offset:0,transform:tf(...from)},...mv.k.map(([o,x,y,...v])=>({offset:o,transform:tf(x,sleepy?-y*.6:y,...v)}))].map(k=>({...k,easing:'ease-in-out'})),{duration:mv.ms});
    b.run=[main];
    if(mv.flap&&!sleepy){
      const n=mv.flap*2,fr=[{transform:`rotate(${wing}deg)`}];
      for(let i=1;i<n;i++)fr.push({transform:`rotate(${i%2?26:-20}deg)`});
      fr.push({transform:'rotate(0deg)'});
      b.flaps.forEach(w=>b.run.push(w.animate(fr,{duration:mv.ms*.94,easing:'linear'})));
    }
    main.onfinish=()=>{stop(b);show(b)};
  });
}

/* ---------- ikona: len hlava, pevné farby, hrubé tvary ---------- */
const HEAD=(m,body,inn,eye)=>{
  const ear=m==='nervozny'?' transform="rotate(16 72 46)"':'',two=s=>`<g transform="matrix(-1 0 0 1 120 0)">${s}</g>${s}`;
  const e=m==='spi'?`<path d="M62 47Q71 53 80 43" fill="none" stroke="${eye}" stroke-width="4" stroke-linecap="round"/>`
    :`<path transform="translate(71 47) rotate(-17) scale(${m==='super'?1.5:1.35},${m==='nervozny'?.95:m==='caka'?1.25:1.5})" d="M-7.200 1C-4 -4.600 3.500 -5 7.600 -1.600C5 3.600 -2.500 4.800 -7.200 1Z" fill="${m==='nervozny'?'#FF7A54':eye}"/>`;
  return two(`<g${ear}><path d="M63 37C68 25 74 13 81 4C88 17 89 33 81 47L66 50Z" fill="${body}"/><path d="M72 37C75 28 78 21 81 15C84 24 83 33 79 41Z" fill="${inn}"/></g>`)+
    `<path d="M60 31C71 31 81 36 83 45C81 55 71 63 60 69C49 63 39 55 37 45C39 36 49 31 60 31Z" fill="${body}"/>`+two(e)};
function icon(m){m=ok(m);
  return 'data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1A0F0C"/><g transform="translate(-9.600 6) scale(.693)">${HEAD(m,'#B5623A','#E8A05C','#FFD08A')}</g></svg>`)}

window.Bat={mount,set,react,level,svg:(m,n=0)=>draw(ok(m),false,level(n)),icon};
})();
