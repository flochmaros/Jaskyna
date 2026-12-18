/* Ušiak, netopier Jaskyne. Jedna kresba pre všetky nálady: nálada je atribút data-m a CSS
   plynulo posúva časti (póza, uši, krídla, oči, ústa). Reakcie idú cez WAAPI na vlastných
   vnorených skupinách, aby sa nebili s náladou ani s dýchaním.
   Bat.mount(el) Bat.set(mood) Bat.react(kind) Bat.svg(mood) Bat.icon(mood) */
(function(){
'use strict';
const MOODS=['spi','caka','rad','super','nervozny'];
const ok=m=>MOODS.includes(m)?m:'caka';
const still=matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- farby odvodené z palety appky ---------- */
const FALL={ivory:'#D9A27A',onacc:'#080504',gold:'#D9733F','gold-lo':'#6B3A20',ash:'#8A6248',ash2:'#4A3324',ember:'#B9483A'};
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
  const night=lum(c.ivory)>lum(c.onacc),cream=[255,244,228];
  const body=night?mix(c['gold-lo'],c.gold,.55):mix(c.gold,c.ash,.28);
  const v={
    body,
    wing:night?mix(c['gold-lo'],c.gold,.12):mix(c.gold,c.ash2,.38),
    rim:night?mix(c.gold,c.ivory,.6):mix(c.gold,c.ivory,.65),
    lite:night?mix(c.gold,c.ivory,.7):mix(c.ash2,c.onacc,.35),
    eye:night?mix(c.ivory,cream,.6):c.onacc,
    ink:night?c.onacc:c.ivory,
    blush:c.ember
  };
  const css=':root{'+Object.keys(v).map(k=>`--bat-${k}:rgb(${v[k].join(',')})`).join(';')+'}';
  if(css!==last)colors.textContent=last=css;
}

/* ---------- kresba, viewBox 0 0 120 120 ---------- */
const two=s=>`<g transform="matrix(-1 0 0 1 120 0)">${s}</g><g>${s}</g>`;
const EAR=`<g class="b-ear"><g class="b-tw"><path class="b-body" d="M62 45C63 24 75 8 95 5C103 23 100 42 85 57Z"/><path class="b-lite" d="M71 42C73 28 80 18 91 14C94 27 91 38 82 48Z"/></g></g>`;
const WING=`<g class="b-wing"><g class="b-flap"><path class="b-mem" d="M80 60C88 44 101 33 117 31C113 43 114 52 117 62C108 60 103 65 102 75C95 72 88 76 84 84Z"/><path class="b-bone" d="M82 62C91 47 102 37 115 33M83 63C95 55 106 56 115 60M83 65C91 64 97 68 101 73"/></g></g>`;
const FOOT=`<path class="b-foot" d="M69 95v6.500M75.500 93v6.500"/>`;
const WRAP=`<g class="b-wrap"><path class="b-mem" d="M90 55C83 69 72 75 54 79C47 85 46 93 50 98C72 102 98 88 90 55Z"/><path class="b-bone" d="M89 62C84 78 72 85 54 86M88 72C82 86 70 92 54 92"/></g>`;
const EYE=x=>`<g transform="translate(${x} 60)"><g class="b-open"><g class="b-blink"><circle class="b-eye" r="11.2"/><g class="b-look"><circle class="b-ink" r="7.4"/><circle class="b-eye" cx="2.6" cy="-2.9" r="2.5"/><circle class="b-eye" cx="-2.6" cy="3" r="1.2"/></g></g></g>`+
  `<path class="b-arc b-joy" d="M-8.5 3.5Q0 -10 8.5 3.5"/><path class="b-arc b-shut" d="M-8.5 -1Q0 8 8.5 -1"/></g>`;
const draw=(m,live)=>`<svg class="bat${live?' bat-live':''}" data-m="${m}" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">`+
`<path class="b-branch" d="M24 9C44 6 72 11 96 7M82 8.800L89 2.500"/>`+
`<g class="b-react"><g class="b-pose"><g class="b-breath">`+
two(WING)+two(FOOT)+two(EAR)+
`<path class="b-body" d="M60 37C64 37 66 39 68 40C83 43 91 55 91 69C91 87 78 98 60 98C42 98 29 87 29 69C29 55 37 43 52 40C54 39 55 33 59 31C59 34 59 36 60 37Z"/>`+
`<g class="b-blush"><ellipse cx="38" cy="75" rx="5.500" ry="3.500"/><ellipse cx="82" cy="75" rx="5.500" ry="3.500"/></g>`+
`<ellipse class="b-lite" cx="60" cy="80" rx="15.500" ry="10.500"/>`+
EYE(46.8)+EYE(73.2)+
`<path class="b-ink" d="M55.800 73.500C55.800 71 64.200 71 64.200 73.500C64.200 75.500 61.500 77 60 77C58.500 77 55.800 75.500 55.800 73.500Z"/>`+
`<path class="b-m b-m-caka" d="M56 82.500Q60 85 64 82.500"/>`+
`<g class="b-m b-m-rad"><path d="M51.500 79.500Q60 89.500 68.500 79.500"/><path class="b-eye b-fang" d="M63 84.300l3-1.900l.2 4.300z"/></g>`+
`<g class="b-m b-m-super"><path class="b-ink" d="M50.500 79.500Q60 82 69.500 79.500C69.500 87 65.500 91 60 91C54.500 91 50.500 87 50.500 79.500Z"/><path class="b-tongue" d="M55 88.500Q60 83.500 65 88.500Q60 92 55 88.500Z"/><path class="b-eye b-fang" d="M63 81l4-.7l-1.400 4z"/></g>`+
`<path class="b-m b-m-nerv" d="M51.500 84q2.830-4.500 5.670 0t5.670 0t5.670 0"/>`+
two(WRAP)+
`<g class="b-drop"><path class="b-eye" d="M94 36C98 42 100 45 100 48.500A6 6 0 0 1 88 48.500C88 45 90 42 94 36Z"/></g>`+
`</g></g></g>`+
`<g class="b-zzz"><path d="M96 40h7l-7 8h7"/><path d="M106 24h9l-9 10h9"/></g></svg>`;

const on=(sel,...m)=>m.map(x=>`.bat[data-m="${x}"] ${sel}`).join(',');
style.textContent=`
.bat{display:block;width:100%;height:100%;overflow:visible;pointer-events:none}
.bat *{transition:transform .55s cubic-bezier(.34,1.35,.5,1),opacity .28s,fill 1.2s,stroke 1.2s}
.bat path,.bat circle,.bat ellipse{stroke-linecap:round;stroke-linejoin:round}
.bat .b-body{fill:var(--bat-body);stroke:var(--bat-rim);stroke-width:2}
.bat .b-mem{fill:var(--bat-wing);stroke:var(--bat-rim);stroke-width:2}
.bat .b-bone{fill:none;stroke:var(--bat-lite);stroke-width:1.6;opacity:.4}
.bat .b-lite{fill:var(--bat-lite)} .bat .b-eye{fill:var(--bat-eye)} .bat .b-ink{fill:var(--bat-ink)}
.bat .b-tongue{fill:var(--bat-blush)} .bat .b-blush{fill:var(--bat-blush);opacity:0}
.bat .b-foot{fill:none;stroke:var(--bat-rim);stroke-width:4.2}
.bat .b-arc{fill:none;stroke:var(--bat-eye);stroke-width:4;opacity:0}
.bat .b-m{fill:none;stroke:var(--bat-ink);stroke-width:2.6;opacity:0}
.bat .b-m-super path{stroke:none} .bat .b-fang{stroke:none}
.bat .b-branch{fill:none;stroke:var(--bat-rim);stroke-width:4;opacity:0;transform:translateY(-6px)}
.bat .b-zzz{fill:none;stroke:var(--bat-rim);stroke-width:2.6;opacity:0}
.bat .b-drop{opacity:0;transform:translateY(-8px)} .bat .b-drop path{stroke:var(--bat-rim);stroke-width:1.6}
.bat .b-react,.bat .b-pose{transform-origin:60px 62px}
.bat .b-breath{transform-origin:60px 98px}
.bat .b-pose{transform:translateY(1px) scale(1.1)}
.bat .b-ear,.bat .b-tw{transform-origin:75px 50px}
.bat .b-wing,.bat .b-flap{transform-origin:82px 64px}
.bat .b-wing{transform:rotate(74deg) scale(.66)}
.bat .b-wrap{transform-origin:90px 62px;transform:scale(.3,.6);opacity:0}
.bat .b-open{transform-origin:0 0}
${on('.b-pose','caka')}{transform:translateY(1px) rotate(-6deg) scale(1.1)}
${on('.b-look','caka')}{transform:translate(2.4px,-2.8px)}
${on('g:not([transform])>.b-ear','caka')}{transform:rotate(9deg)}
${on('.b-m-caka','caka','spi')}{opacity:1}
${on('.b-m-rad','rad')}{opacity:1}
${on('.b-blush','rad','super','smiech')}{opacity:.55}
${on('.b-wing','rad')}{transform:rotate(50deg) scale(.68)}
${on('.b-m-super','super','smiech')}{opacity:1}
${on('.b-joy','super','smiech')}{opacity:1}
${on('.b-open','super','smiech','spi')}{opacity:0;transform:scaleY(.15)}
${on('.b-pose','super')}{transform:translateY(1px) scale(1)}
${on('.b-wing','super')}{transform:none}
${on('.b-ear','super')}{transform:rotate(-4deg)}
${on('.b-m-nerv','nervozny')}{opacity:1}
${on('.b-drop','nervozny')}{opacity:1;transform:none}
${on('.b-look','nervozny')}{transform:scale(.74)}
${on('.b-open','nervozny')}{transform:scale(1.1)}
${on('.b-ear','nervozny')}{transform:rotate(20deg) scale(.94)}
${on('.b-wing','nervozny')}{transform:rotate(88deg) scale(.58)}
${on('.b-pose','spi')}{transform:translateY(-12px) rotate(180deg) scale(1)}
${on('.b-shut','spi')}{opacity:1}
${on('.b-wrap','spi')}{opacity:1;transform:none}
${on('.b-wing','spi')}{opacity:0;transform:rotate(95deg) scale(.4)}
${on('.b-branch','spi')}{opacity:1;transform:none}
${on('.b-zzz','spi')}{opacity:.9}
.bat[data-m="spi"].b-peek .b-open{opacity:1;transform:none}
.bat[data-m="spi"].b-peek .b-shut{opacity:0}
.bat-live .b-breath{animation:bat-breath 3.4s ease-in-out infinite alternate}
.bat-live .b-blink{animation:bat-blink 5.3s linear infinite}
.bat-live .b-tw{animation:bat-ear 8.7s ease-in-out infinite}
.bat-live [transform]>.b-ear .b-tw{animation-duration:12.1s;animation-delay:-5s}
.bat-live .b-zzz path{animation:bat-z 3.4s ease-in-out infinite}
.bat-live .b-zzz path+path{animation-delay:.6s}
.bat-live .b-drop path{animation:bat-drop 2.4s ease-in infinite}
@keyframes bat-breath{from{transform:none}to{transform:scale(1.012,1.03)}}
@keyframes bat-blink{0%,94%,100%{transform:none}96.500%,97.500%{transform:scaleY(.08)}}
@keyframes bat-ear{0%,90%,100%{transform:none}92%{transform:rotate(11deg)}94%{transform:rotate(-4deg)}96%{transform:rotate(7deg)}}
@keyframes bat-z{0%{opacity:0;transform:translateY(5px)}40%,70%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-5px)}}
@keyframes bat-drop{0%{opacity:0;transform:translateY(-3px)}20%,65%{opacity:1;transform:none}100%{opacity:0;transform:translateY(9px)}}
@media (prefers-reduced-motion:reduce){.bat,.bat *{animation:none!important;transition:none!important}}
`;
document.head.append(colors,style);
paint();
// appka mení paletu cez style na <html>
new MutationObserver(paint).observe(document.documentElement,{attributes:true,attributeFilter:['style','class']});

/* ---------- živé kusy ---------- */
let mood='caka',bats=[];
const alive=()=>bats=bats.filter(b=>b.svg.isConnected);
const show=b=>b.svg.setAttribute('data-m',b.face||mood);
function mount(el){
  if(!el)return;
  bats=bats.filter(b=>{if(b.el===el)stop(b);return b.el!==el});
  el.innerHTML=draw(mood,true);
  const svg=el.firstElementChild;
  bats.push({el,svg,body:svg.querySelector('.b-react'),flaps:[...svg.querySelectorAll('.b-flap')],run:[],kind:'',face:''});
}
function set(m){mood=ok(m);alive().forEach(show)}

/* snímky: [čas 0-1, x, y, otočenie, scaleX, scaleY]; vždy rovnaký tvar, aby prechod nikdy neskákal */
const MOVES={
  task:{ms:620,face:'rad',flap:2,k:[[.16,0,4,0,1.07,.9],[.45,0,-15,-4,.96,1.06],[.74,0,2,0,1.05,.94],[1,0,0,0,1,1]]},
  poke:{ms:760,face:'smiech',flap:0,k:[[.14,0,1,-6,1.03,.97],[.3,0,-2,6,.98,1.03],[.46,0,1,-5,1.03,.97],[.62,0,-1,4,.99,1.02],[.8,0,0,-2,1,1],[1,0,0,0,1,1]]},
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
function icon(m){
  m=ok(m);
  const e='#FFF0DC',k='#140B07',w='#8A4320',ln=`fill="none" stroke="${e}" stroke-width="4.600" stroke-linecap="round"`;
  const both=s=>[22.5,41.5].map(x=>`<g transform="translate(${x} 37)">${s}</g>`).join('');
  const eye=(r,x,y)=>both(`<circle r="8.600" fill="${e}"/><circle cx="${x}" cy="${y}" r="${r}" fill="${k}"/>`);
  const eyes={spi:both(`<path d="M-5.500 -1Q0 5.500 5.500 -1" ${ln}/>`),super:both(`<path d="M-5.500 3Q0 -7 5.500 3" ${ln}/>`),
    caka:eye(5.2,1.6,-1.8),rad:eye(5.4,0,0),nervozny:eye(3.4,0,0)}[m];
  const mouth={rad:`<path d="M26.500 49Q32 55 37.500 49" fill="none" stroke="${k}" stroke-width="3.400" stroke-linecap="round"/>`,
    super:`<path d="M24.500 46.500H39.500Q39 56 32 56Q25 56 24.500 46.500Z" fill="${k}"/>`}[m]||`<path d="M29.500 50.500H34.500" stroke="${k}" stroke-width="3.400" stroke-linecap="round"/>`;
  const wing='<path d="M46 33C50 24 56 19 63 18C61 26 62 33 63 40C58 39 56 42 55 48C51 46 48 48 45 52Z"/>',ear='<path d="M33 22C34 11 40 3 51 1C55 12 53 24 47 33Z"/>';
  const pair=s=>`<g transform="matrix(-1 0 0 1 64 0)">${s}</g>${s}`;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><g stroke="#5A2C15" stroke-width="1.800" stroke-linejoin="round"><g fill="${w}">${pair(wing)}</g><g fill="#D9733F">${pair(ear)}<circle cx="32" cy="39.500" r="21"/></g></g>`+
    `<g fill="${w}">${pair('<path d="M39 19C41 12 44 8 49 6C51 13 50 19 47 24Z"/>')}</g>${eyes}${mouth}`+
    (m==='nervozny'?`<path d="M56 8C60 14 62 17 62 20A5.500 5.500 0 0 1 51 20C51 17 53 14 56 8Z" fill="${e}" stroke="#5A2C15" stroke-width="1.500"/>`:'')+`</svg>`;
  return 'data:image/svg+xml,'+encodeURIComponent(svg);
}

window.Bat={mount,set,react,svg:m=>draw(ok(m),false),icon};
})();
