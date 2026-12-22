/* Zdravie: správa od Claude, dnešok, vývoj po dňoch a posledné tréningy. Údaje z hodiniek sú iba na čítanie.
   Zdravie.render(el,S,{garmin:{at,dni},when(ts),on}) celá stránka; Zdravie.side(el,S,{…,open()}) stĺpec na počítači, vráti false, keď nemá čo ukázať;
   Zdravie.dnes(S) dnešná správa (rd-RRRR-MM-DD) alebo undefined. Dátumy, čistenie údajov a grafy sú v stats.js (Stats.u). */
(function(root){
  const U=Stats.u,{esc,txt,nf,hm,add}=U;
  const VD=['v pondelok','v utorok','v stredu','vo štvrtok','v piatok','v sobotu','v nedeľu'];
  const FRESH=3; // koľko dní dozadu sa ešte ukáže správa alebo posledné údaje
  const st={mode:'w',off:0,sel:'',el:null,S:null,cb:null,ro:null,w:0,m:null};

  /* koľko dní dozadu slovom; ďalej než 3 dni sa nikdy neukazuje */
  const kedy=(d,t)=>d===t?'dnes':d===add(t,-1)?'včera':VD[U.dow(d)]+' '+U.dm(d);
  function sprava(S,t){
    let best=null;U.objs(S&&S.notes).forEach(n=>{const m=/^rd-(\d{4}-\d{2}-\d{2})$/.exec(n.id);
      if(m&&m[1]<=t&&m[1]>=add(t,-FRESH)&&(txt(n.t)||txt(n.b))&&(!best||m[1]>best.d))best={d:m[1],t:txt(n.t),b:txt(n.b)}});
    return best;
  }
  const dnes=S=>{const t=U.today(),s=sprava(S,t);return s&&s.d===t?s:undefined};

  /* dnešok; kým z neho nič nie je, posledný deň s údajmi, najviac 3 dni starý */
  function teraz(gar,t){
    const has=g=>g&&(g.spanok||g.kroky||g.tep||g.stres||g.bbMax);
    for(let i=0;i<=FRESH;i++){const d=add(t,-i),g=gar.get(d);if(has(g))return {d,g,live:!i}}
    return null;
  }
  /* porovnanie s vlastným zvykom: rozdiel do eq sa berie ako rovnako. Priebežné číslo (kroky, stres, Body Battery dnes)
     sa neporovnáva, iba sa k nemu napíše, koľko to býva (run); pri krokoch ani to nie (calm), nech text nenaháňa. */
  const NUM=[
    {f:'bbMax',n:'Body Battery',eq:3,a:'viac',b:'menej',run:1},
    {f:'tep',n:'Pokojový tep',eq:1,a:'vyšší',b:'nižší',unit:'/min'},
    {f:'stres',n:'Stres',eq:2,a:'vyšší',b:'nižší',run:1,pre:'zatiaľ'},
    {f:'kroky',n:'Kroky',eq:h=>h*.05,a:'viac',b:'menej',run:1,pre:'zatiaľ',calm:1,fmt:d=>nf(Math.max(100,Math.round(d/100)*100))}];
  const rozdiel=(v,h,eq,a,b,fmt)=>Math.abs(v-h)<=eq?'ako zvyčajne':`o ${fmt(Math.abs(v-h))} ${v>h?a:b} ako zvyčajne`;
  function udaje(gar,x){
    const zvyk=f=>U.habit(gar,f,x.d);
    const s=x.g.spanok,hs=zvyk('spanok');
    const o={sleep:s,usual:hs,cmp:s&&hs?rozdiel(s,hs,10,'viac','menej',hm):'',nums:NUM.map(q=>{
      const v=x.g[q.f],h=zvyk(q.f),run=x.live&&q.run;
      return {n:q.n,f:q.f,h,v:v?nf(v):'',unit:q.unit||'',
        s:!v?(x.live?'zatiaľ nenamerané':'nenamerané'):run?[q.pre,h&&!q.calm?'zvyčajne '+h:''].filter(Boolean).join(', '):h?rozdiel(v,h,typeof q.eq==='function'?q.eq(h):q.eq,q.a,q.b,q.fmt||nf):''}})};
    o.learn=(s&&!hs)||o.nums.some(n=>n.v&&!n.h);
    o.ver=x.live?verdikt(x.g,hs,zvyk('tep'),zvyk('bbMax')):null;
    return o;
  }
  /* jedna veta o tom, ako na tom dnes je. Každý meraný signál so zvykom je -1 (únava), 0 (bežné) alebo 1 (lepšie než zvyk):
       spánok aspoň o 45 min kratší než zvyk alebo pod 7 h; tep aspoň o 4 vyšší; najvyššia Body Battery aspoň o 15 nižšia.
     Treba aspoň dva signály. Body Battery sa ráta, až keď je známy dnešný spánok: predtým maximum patrí ešte noci. */
  function verdikt(g,hs,ht,hb){
    const a=[],sig=(v,low,high)=>v<=low?-1:v>=high?1:0;
    if(g.spanok&&hs){const d=g.spanok-hs,k=g.spanok<420?-1:sig(d,-45,45);
      a.push({k,t:Math.abs(d)<=10&&k>=0?'spánok máš bežný':k<0&&d>-45?'spal si '+hm(g.spanok):`spal si o ${hm(Math.abs(d))} ${d>0?'viac':'menej'}`})}
    if(g.tep&&ht){const d=g.tep-ht,k=-sig(d,-4,4);a.push({k,t:Math.abs(d)>1?`tep máš o ${Math.abs(d)} ${d>0?'vyšší':'nižší'}`:'tep máš bežný'})}
    if(g.bbMax&&hb&&g.spanok){const d=g.bbMax-hb,k=sig(d,-15,15);a.push({k,t:Math.abs(d)>3?`Body Battery máš o ${Math.abs(d)} ${d>0?'vyššiu':'nižšiu'}`:'Body Battery máš bežnú'})}
    if(a.length<2)return null;
    const bad=a.filter(x=>x.k<0),good=a.filter(x=>x.k>0),why=[...bad,...good,...a.filter(x=>!x.k)].slice(0,2);
    return {t:bad.length>1?'Unavený, dopraj si ľahší deň':bad.length?'Trochu unavený':good.length?'Oddýchnutý':'Bežný deň',why:U.cap(why.map(x=>x.t).join(', '))+'.'};
  }

  /* kruh spánku: plný kruh = 8 hodín, rovnako ako vo widgete na ploche */
  function dial(min,cls){
    const c=66,r=60,C=2*Math.PI*r,a=Math.min(1,(min||0)/480);
    return `<svg class="zd-dial ${cls||''}" viewBox="0 0 132 132" role="img" aria-label="${min?'Spánok '+hm(min)+' z 8 hodín':'Spánok nenameraný'}">
      <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="var(--track)" stroke-width="4"/>
      ${min?`<circle class="arc" cx="${c}" cy="${c}" r="${r}" fill="none" stroke="var(--gold)" stroke-width="4" stroke-linecap="round" stroke-dasharray="${(C*a).toFixed(1)} ${a<1?(C+4).toFixed(1):0}" transform="rotate(-90 ${c} ${c})"/>`:''}
      <text x="${c}" y="${c+7}" text-anchor="middle" font-size="30" font-weight="300" style="fill:var(${min?'--ivory':'--ash'})">${min?U.hc(min):'–'}</text>
      <text x="${c}" y="${c+27}" text-anchor="middle" font-size="12.5" style="fill:var(--ash)">z 8 hodín</text></svg>`;
  }

  const CSS=`
.zd section.msg{border-top:0;padding-top:22px}
.zd .msg .cap,.zs .cap{display:flex;align-items:center;gap:9px;font-size:12.5px;color:var(--ash);margin-bottom:8px}
.zd .msg .cap::before,.zs .cap::before{content:"";width:5px;height:5px;background:var(--gold);transform:rotate(45deg);flex:none}
.zd .ver{margin:-4px 0 22px}
.zd .ver b{display:block;font-size:24px;font-weight:300;line-height:1.25;letter-spacing:.2px}
.zd .ver span{display:block;font-size:15px;color:var(--ash);line-height:1.45;margin-top:4px}
.zd h3 small{font-size:14px;font-weight:400;color:var(--ash);margin-left:6px}
.zd .msg .big{font-size:21px;font-weight:400;line-height:1.3;letter-spacing:.2px;margin-bottom:8px;overflow-wrap:anywhere}
.zd .top{display:flex;align-items:center;gap:20px;margin-bottom:20px}
.zd-dial{flex:0 0 132px;width:132px;height:132px;display:block;overflow:visible}
.zd-dial text{font-family:inherit}
.zd .top .k{font-size:13px;color:var(--ash);margin-bottom:3px}
.zd .top .c{font-size:18px;font-weight:300;line-height:1.35}
.zd .top .c+.u{margin-top:6px}
.zd .top .u{font-size:14px;color:var(--ash);line-height:1.45}
.zd .su{font-size:15px;line-height:1.45;margin-bottom:14px}
.zd .tr{display:flex;justify-content:space-between;align-items:baseline;gap:14px;padding:11px 0;border-top:1px solid var(--hair)}
.zd .tr b{display:block;font-weight:400;font-size:16px}
.zd .tr span{font-size:13px;color:var(--ash);line-height:1.4}
.zd .tr .q{font-size:14px;color:var(--ivory);white-space:nowrap;text-align:right}
.zd .none{display:flex;flex-direction:column;align-items:center;gap:22px;text-align:center;padding:52px 20px 40px;max-width:360px;margin:0 auto}
@container st (min-width:640px){
  .zd .now{display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:48px;align-items:center}
  .zd .now .top{margin:0} .zd .now .fresh{grid-column:1/-1}
  .zd .now .top .t{max-width:190px}
}
@container st (min-width:860px){
  .zd section.msg,.zd section.today{border-top:0;padding-top:0}
  .zd .now .top{gap:26px} .zd .now .zd-dial{flex-basis:168px;width:168px;height:168px}
}
@container st (min-width:860px) and (max-width:1080px){.zd .now{grid-template-columns:1fr;row-gap:22px}}
.zs .big{font-size:17px;line-height:1.35;margin-bottom:4px;overflow-wrap:anywhere}
.zs .tx2{font-size:15px;line-height:1.5;color:var(--ash);white-space:pre-wrap;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;overflow:hidden}
.zs .bd2{display:block;width:100%;text-align:left;padding:20px 0 0;margin-bottom:22px}
.zs .bd2:hover .big{color:var(--gold)}
.zs .rw{display:flex;justify-content:space-between;align-items:baseline;gap:14px;padding:11px 0;border-top:1px solid var(--hair)}
.zs .rw span{font-size:15px} .zs .rw small{display:block;font-size:13px;color:var(--ash);line-height:1.4}
.zs .rw em{font-style:normal;font-size:19px;font-weight:300;white-space:nowrap}
.zs .fr{font-size:12.5px;color:var(--ash);padding:20px 0 8px}
.zs .nic{font-size:15px;color:var(--ash);line-height:1.5;border-top:1px solid var(--hair);padding-top:12px}
@media(prefers-reduced-motion:no-preference){.zd-dial.in .arc{animation:zdarc .9s cubic-bezier(.2,.8,.2,1)}@keyframes zdarc{from{stroke-dasharray:0 400}}}
`;
  function css(){U.ensureCss();if(document.getElementById('zd-css'))return;const s=document.createElement('style');s.id='zd-css';s.textContent=CSS;document.head.appendChild(s)}

  /* ---------- časti stránky ---------- */
  const nadpis=(x,t)=>x.live?`Dnes <small>${U.long(t)}</small>`:'Naposledy '+kedy(x.d,t);
  const POZN='Porovnanie so zvykom pribudne po 7 dňoch s hodinkami.',ZVYK='„Zvyčajne“ znamená za posledné 4 týždne.';
  function msgHTML(s,t){
    if(!s)return '<section class="msg"><div class="muted">Claude dnes ešte nič nenapísal.</div></section>';
    return `<section class="msg"><div class="cap">Claude, ${kedy(s.d,t)}</div>${s.t?`<div class="big">${esc(s.t)}</div>`:''}${s.b?`<div class="rev">${esc(s.b)}</div>`:''}</section>`;
  }
  function todayHTML(m,anim){
    const x=m.x,at=m.at&&st.cb.when?`Hodinky naposledy ${esc(st.cb.when(m.at))}.`:'';
    if(!x)return `<section class="today"><h3>Dnes</h3><div class="muted">Posledné údaje z hodiniek sú z ${U.dm(m.last)}</div></section>`;
    const o=udaje(m.gar,x);
    return `<section class="today"><h3>${nadpis(x,m.t)}</h3>${o.ver?`<div class="ver"><b>${o.ver.t}</b><span>${esc(o.ver.why)}</span></div>`:''}<div class="now"><div class="top">${dial(o.sleep,anim?'in':'')}<div class="t"><div class="k">Spánok</div>
        ${o.sleep?(o.cmp?`<div class="c">${U.cap(o.cmp)}</div>`:`<div class="c">Spal si ${hm(o.sleep)}</div>`)+(o.usual?`<div class="u">Zvyčajne ${hm(o.usual)}</div>`:'')
          :`<div class="u">${x.live?'Dnešný spánok hodinky zatiaľ nemajú.':'Spánok hodinky nenamerali.'}</div>`}</div></div>
      <div class="nums">${o.nums.map(n=>`<div class="num"><div class="k">${n.n}</div><div class="v ${n.v?'':'no'}">${n.v||'–'}${n.v&&n.unit?` <small>${n.unit}</small>`:''}</div><div class="s">${n.s}</div></div>`).join('')}</div>
      <div class="fresh">${[o.usual||o.nums.some(n=>n.h)?ZVYK:'',o.learn?POZN:'',at].filter(Boolean).join(' ')}</div></div></section>`;
  }
  /* výpis dňa má navyše stres a kroky, ktoré v grafe nie sú */
  function fakty(r){const g=r.g||{},n=(f,no,s)=>[no[0],g[f]?s||nf(g[f]):'',no[1]];
    return [U.fSleep(r),n('tep',['Pokojový tep','nenameraný'],g.tep+' /min'),n('stres',['Stres','nenameraný']),
      n('bbMax',['Body Battery','nenameraná'],(g.bbMin?g.bbMin+' až ':'najviac ')+g.bbMax),n('kroky',['Kroky','nenamerané']),U.fTrain(r)]}
  function trendHTML(m,W){
    const get=f=>r=>r.g&&r.g[f]||null,ref=f=>{const h=U.habit(m.gar,f,U.until(m));return h?[h,nf(h)]:null},no='v tomto období nenamerané';
    const any=m.rows.some(r=>r.g);
    return `<section><h3>Vývoj</h3>${U.head(st,m.p)}<div style="height:14px"></div>${any?U.dayChart(m,W,st,[U.sleepLane(m),
      {t:'Pokojový tep',k:'dots',h:52,v:get('tep'),span:10,lab:nf,ref:ref('tep'),none:no},
      {t:'Body Battery, od najnižšej po najvyššiu',k:'range',h:56,v:get('bbMax'),lo:get('bbMin'),lab:nf,ref:ref('bbMax'),none:no},
      U.trainLane()],fakty):'<div class="muted">V tomto období hodinky nič nenamerali.</div>'}</section>`;
  }
  /* tréningy za posledných 7 dní a zvyčajný týždeň: 4 týždne pred tým, prepočítané na dni, z ktorých sú údaje (aspoň 14) */
  function sucet(m){
    const min=(a,b)=>{let s=0,n=0;for(let i=a;i<b;i++){const g=m.gar.get(add(m.t,-i));if(g&&g.tr){n++;s+=g.tr.reduce((q,x)=>q+x.min,0)}}return {s,n}};
    const w=min(0,7),p=min(7,35);if(!w.n)return '';
    const z=p.n>=14?Math.round(p.s/p.n*7):0;
    return w.s||z?`<div class="su">Za 7 dní ${w.s?hm(w.s):'bez tréningu'}${z?`, zvyčajne ${hm(z)} za týždeň`:''}</div>`:'';
  }
  function trainHTML(m){
    const all=[];let known=false;m.gar.forEach((g,d)=>{if(d>m.t||!g.tr)return;known=true;g.tr.forEach(x=>all.push({d,...x}))});
    all.sort((a,b)=>a.d!==b.d?(a.d<b.d?1:-1):a.c.padStart(5,'0')<b.c.padStart(5,'0')?1:-1);
    return `<section><h3>Posledné tréningy</h3>${sucet(m)}${all.length?all.slice(0,6).map(x=>`<div class="tr"><div><b>${U.cap(U.sport(x.typ))}</b><span>${x.d===m.t?'dnes':x.d===add(m.t,-1)?'včera':U.long(x.d)}${x.c?' o '+x.c:''}</span></div>
      <div class="q">${[x.min?hm(x.min):'',x.km?nf(x.km,1)+' km':''].filter(Boolean).join(', ')}</div></div>`).join('')
      :`<div class="muted">${known?'Keď si zapneš tréning na hodinkách, objaví sa tu.':'Tréningy hodinky zatiaľ neposlali.'}</div>`}</section>`;
  }

  function paint(){
    const el=st.el;if(!el||!el.isConnected)return;
    css();st.w=el.clientWidth;
    const t=U.today(),gar=U.garminDays(st.cb.garmin),p=U.span(st.mode==='w'?7:30,st.off,t),s=sprava(st.S,t);
    const m=st.m={t,gar,p,at:st.cb.garmin&&+st.cb.garmin.at||0,x:teraz(gar,t),rows:p.days.map(d=>({d,g:gar.get(d)||null,today:d===t}))};
    const mer=m.rows.filter(r=>r.g);m.def=mer.length?mer[mer.length-1].d:''; // bez výberu ukáž posledný deň s údajmi
    const last=[...gar.keys()].filter(d=>d<=t).sort().pop();m.last=last;
    const W=U.widths(el),anim=st.anim;st.anim=false;
    if(!last){el.innerHTML=`<div class="st zd">${s?msgHTML(s,t):''}<div class="none">${dial(0)}<div class="muted">${st.cb.on?'Hodinky zatiaľ neposlali žiadne údaje.':'Údaje z hodiniek sa ukážu, keď v Nastaveniach zapneš synchronizáciu.'}</div></div></div>`;el.onclick=null;return}
    /* na mobile ide správa prvá, na počítači je v pravom stĺpci */
    el.innerHTML=`<div class="st zd"><div class="cols"><div class="col"><!-- -->${todayHTML(m,anim).replace('<section','<section style="order:1"')}${trendHTML(m,W).replace('<section','<section style="order:2"')}</div>
      <div class="col">${msgHTML(s,t)}${trainHTML(m).replace('<section','<section style="order:3"')}</div></div></div>`;
    U.wire(el,st,paint,fakty);
  }

  /* stĺpec na počítači pri Dnes */
  function side(el,S,cb){
    const t=U.today(),s=sprava(S,t),gar=U.garminDays(cb.garmin),x=teraz(gar,t);
    if(!s&&!x){el.innerHTML='';return false}
    css();let h='<h2 class="colh">Zdravie<button data-z>Celé zdravie</button></h2><div class="zs">';
    if(s)h+=`<button class="bd2" data-z><span class="cap">Claude, ${kedy(s.d,t)}</span>${s.t?`<span class="big" style="display:block">${esc(s.t)}</span>`:''}${s.b?`<span class="tx2">${esc(U.tight(s.b))}</span>`:''}</button>`;
    if(x){const o=udaje(gar,x);if(!s&&o.ver)h+=`<button class="bd2" data-z><span class="big" style="display:block">${o.ver.t}</span><span class="tx2">${esc(o.ver.why)}</span></button>`;
      const row=(n,v,u,c)=>`<div class="rw"><span>${n}${c?`<small>${c}</small>`:''}</span><em>${v}${u?` <small style="display:inline">${u}</small>`:''}</em></div>`,
        rows=(o.sleep?row('Spánok',hm(o.sleep),'',o.cmp):'')+['bbMax','tep'].map(f=>{const n=o.nums.find(n=>n.f===f);return n.v?row(n.n,n.v,n.unit,n.s):''}).join('');
      h+=(x.live?'':`<div class="fr"${s?' style="padding-top:0"':''}>${nadpis(x,t)}</div>`)+`<div${s||!x.live?'':' style="margin-top:14px"'}>`+(rows||`<div class="nic">${x.live?'Dnešný spánok a tep hodinky zatiaľ nemajú.':'Spánok a tep hodinky nenamerali.'}</div>`)+'</div>'}
    el.innerHTML=h+'</div>';
    el.onclick=e=>{if(e.target.closest('[data-z]'))cb.open()};
    return true;
  }
  root.Zdravie={render:(el,S,cb)=>{U.mount(st,el,S,cb,paint)},side,dnes,anim(){st.anim=true}};
})(typeof self!=='undefined'?self:globalThis);
