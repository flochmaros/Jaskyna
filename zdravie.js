/* Zdravie: správa od Claude, dnešok, vývoj po dňoch a posledné tréningy. Údaje z hodiniek sú iba na čítanie.
   Zdravie.render(el,S,{garmin:{at,dni},when(ts),on,openDay(d),pocit(),ntf,openNtf()}) celá stránka; pocit() = HTML voľby, ako sa dnes cíti (index.html), ntf = upozornenia sa dajú zapnúť;
   Zdravie.side(el,S,{…,open()}) stĺpec na počítači, vráti false, keď nemá čo ukázať; Zdravie.riadok(S,garmin) jeden farebný riadok do Úloh alebo null;
   Zdravie.dnes(S) dnešná správa (rd-RRRR-MM-DD) alebo undefined; Zdravie.nabeh(gar,d,zapisy) nábeh na chorobu.
   Dátumy, čistenie údajov, bežné pásmo, stavy a grafy sú v stats.js (Stats.u). */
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
  /* ---------- nábeh na chorobu ----------
     gar = Map z garminDays (alebo surové {dni}), d = deň RRRR-MM-DD, zapisy = denník. Prahy sú v stats.js (PR) a tie isté má server.
     Signál dňa: tep aspoň o 4 vyšší a z aspoň 2; stres aspoň o 10 vyšší a z aspoň 1,5; najvyššia Body Battery aspoň o 20 nižšia; spánok aspoň o 90 min kratší.
     Poplach dňa: tep a k nemu ďalší signál, alebo v denníku „Niečo na mňa lezie“ a aspoň jeden signál. Hlási sa, keď platí pre d alebo deň predtým.
     Vráti {stav:'' | 'poplach' | 'mierny' (dnes sa cíti dobre) | 'chory', den, dovody:[{f,o}], dni koľko dní po sebe, rodic, zs}. */
  const SIG=['tep','stres','bbMax','spanok'];
  function nabeh(gar,d,zapisy){
    const G=gar instanceof Map?gar:U.garminDays(gar&&gar.dni?gar:{dni:gar||{}}),J=U.pocity({journal:zapisy}),zs=x=>U.pocit(J.get(x));
    const den=x=>{const g=G.get(x)||{},s=SIG.map(f=>({f,v:g[f],p:g[f]?U.pasmo(G,f,x):null})).filter(q=>U.signal(q.f,q.v,q.p)).map(q=>({f:q.f,o:Math.abs(q.v-q.p.h)}));
      return {s,on:(s.length>1&&s[0].f==='tep')||(zs(x)===2&&s.length>0)}};
    const z=zs(d),a=den(d),b=den(add(d,-1)),hit=a.on?d:b.on?add(d,-1):'';
    let dni=0;if(hit)while(dni<14&&den(add(hit,-dni)).on)dni++;
    const stav=z===3?'chory':!hit?'':z===1?'mierny':'poplach';
    return {stav,den:hit,dovody:!hit?[]:hit===d?a.s:b.s,dni,rodic:z>1&&!!stav||dni>1,zs:z};
  }
  const DOV={tep:o=>`pokojový tep o ${o} vyšší`,stres:o=>`stres o ${o} vyšší`,bbMax:o=>`Body Battery o ${o} nižšia`,spanok:o=>`spánok o ${hm(o)} kratší`};
  const dovody=n=>U.cap(n.dovody.map(q=>DOV[q.f](q.o)).join(', '));
  const nab=(S,gar,t)=>nabeh(gar,t,S&&S.journal);

  /* údaje jedného dňa: {f,n,v číslo,t text,p pásmo,s stav}. Priebežné čísla dneška (kroky, stres, Body Battery) rieši U.stav */
  const NUM=[['bbMax','Body Battery'],['tep','Pokojový tep','/min'],['stres','Stres'],['kroky','Kroky']];
  function udaje(gar,x,n){
    const one=(f,nm,unit)=>{const v=x.g[f],p=U.pasmo(gar,f,x.d);return {f,n:nm,unit:unit||'',v,p,t:v?f==='spanok'?U.hc(v):nf(v):'',s:U.stav(f,v,p,x.live,!!x.g.spanok)}};
    const sp=one('spanok','Spánok'),all=[sp,...NUM.map(q=>one(...q))];
    if(sp.v&&sp.v<420&&sp.p&&sp.s.k!=='bad')sp.s={k:'warn',d:sp.s.d,w:(sp.s.k?sp.s.w+', ':'')+'pod 7 hodín'}; // to isté hovorí verdikt
    const o={sp,nums:all.slice(1),learn:all.some(q=>q.v&&!q.p),usual:all.some(q=>q.p)};
    /* najvýraznejšia odchýlka ide prvá: najprv červené, potom o koľko násobkov pásma je mimo */
    const sev=q=>(q.s.k==='bad'?100:q.s.k==='warn'?0:NaN)+Math.abs(q.s.d)/(q.p?q.p.w:1);
    o.dev=all.filter(q=>q.s.k==='bad'||q.s.k==='warn').sort((a,b)=>sev(b)-sev(a));
    const h=f=>{const q=all.find(q=>q.f===f);return q.p?q.p.h:0};
    let v=x.live?verdikt(x.g,h('spanok'),h('tep'),h('bbMax')):null;
    if(v&&n){const st=all.find(q=>q.f==='stres').s;
      if(n.stav==='chory'||(n.stav&&n.den===x.d))v=null; // dôvody už hovorí pás nad tým
      else if(v.k==='ok'&&n.stav)v={k:'',t:'Dnes sú čísla bližšie k bežným',why:v.why};
      else if(v.k==='ok'&&(st.k==='bad'||st.k==='warn'))v={k:'warn',t:'Dnes máš vyšší stres',why:v.why};
      else if(v.k==='ok'&&n.zs===2)v={k:'',t:'Hodinky nehlásia nič zvláštne',why:v.why}}
    o.ver=v;return o;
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
    return {k:bad.length>1?'bad':bad.length?'warn':'ok',t:bad.length>1?'Unavený, dopraj si ľahší deň':bad.length?'Trochu unavený':good.length?'Oddýchnutý':'Bežný deň',why:U.cap(why.map(x=>x.t).join(', '))+'.'};
  }

  /* kruh spánku: plný kruh = 8 hodín, rovnako ako vo widgete na ploche; farba podľa stavu, bežný je tlmený */
  const FAZY=[['hlboky','Hlboký'],['rem','REM'],['lahky','Ľahký']];
  /* fázy dávajú zmysel, len keď spolu pokrývajú celý spánok (staršie dni a niektoré noci ich nemajú) */
  const fazy=g=>{const s=FAZY.reduce((a,[f])=>a+(g&&g[f]||0),0);return s&&Math.abs(s-g.spanok)<=5?FAZY.map(([f,n],i)=>({n,v:g[f]||0,p:(g[f]||0)/s,c:'--fz'+(i+1)})).filter(q=>q.v):null};
  function dial(min,k,cls,F){
    const c=66,r=58,C=2*Math.PI*r,a=Math.min(1,(min||0)/480),gap=F&&F.length>1?2.6:0;let od=0;
    const oblik=F?F.map(q=>{const l=C*a*q.p,o=`<circle class="arc" cx="${c}" cy="${c}" r="${r}" fill="none" stroke="var(${q.c})" stroke-width="10" stroke-dasharray="${Math.max(1,l-gap).toFixed(1)} ${(C+9).toFixed(1)}" transform="rotate(${(od/C*360-90).toFixed(1)} ${c} ${c})"/>`;od+=l;return o}).join('')
      :min?`<circle class="arc" cx="${c}" cy="${c}" r="${r}" fill="none" stroke="var(--${k||'ash'})" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(C*a).toFixed(1)} ${a<1?(C+9).toFixed(1):0}" transform="rotate(-90 ${c} ${c})"/>`:'';
    return `<svg class="zd-dial ${cls||''}" viewBox="0 0 132 132" role="img" aria-label="${min?'Spánok '+hm(min)+' z 8 hodín':'Spánok nenameraný'}">
      <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="var(--track)" stroke-width="9"/>
      ${oblik}
      <text x="${c}" y="${c+9}" text-anchor="middle" font-size="36" font-weight="300" style="fill:var(--${min?k||'ivory':'ash'})">${min?U.hc(min):'–'}</text>
      <text x="${c}" y="${c+28}" text-anchor="middle" font-size="12.5" style="fill:var(--ash)">z 8 hodín</text></svg>`;
  }
  const fazyHTML=(F,g)=>F?`<div class="fz">${F.map(q=>`<span><i style="background:var(${q.c})"></i>${q.n}<b>${U.hc(q.v)}</b></span>`).join('')}${g.bdenie?`<small>Bdel si ${hm(g.bdenie)}. Fázy hodinky iba odhadujú.</small>`:'<small>Fázy hodinky iba odhadujú.</small>'}</div>`:'';
  /* stupnica: bežné pásmo a na nej dnešná poloha. Stred je zvyk, okraje sa roztiahnu, keď je hodnota ďalej. */
  function stupnica(q){
    if(!q.v||!q.p)return '';
    const {h,w}=q.p,half=Math.max(w*2.6,Math.abs(q.v-h)*1.12),lo=Math.max(0,h-half),hi=Math.min(q.f==='bbMax'?100:1e9,h+half),X=v=>((Math.max(lo,Math.min(hi,v))-lo)/(hi-lo)*100).toFixed(1);
    const a=X(h-w),b=X(h+w);
    return `<div class="sc" aria-hidden="true"><i style="left:${a}%;width:${(b-a).toFixed(1)}%"></i><b style="left:${X(q.v)}%"></b></div>`;
  }
  /* hranice pásma slovom; pri celých číslach je krajná hodnota ešte bežná */
  function hranice(q,live){
    if(!q.v||!q.p)return '';const {h,w}=q.p,f=q.f==='spanok'?v=>U.hc(Math.round(v/5)*5):q.f==='kroky'?v=>nf(Math.round(v/100)*100):v=>nf(Math.round(v)),e=q.f==='spanok'||q.f==='kroky'?0:1;
    return `bežne ${f(h-w+e)} až ${f(Math.min(q.f==='bbMax'?100:1e9,h+w-e))}${q.f==='kroky'&&live?' za deň':''}`;
  }
  const slovo=(q,x)=>q.v?q.s.w?`<div class="ms">${U.iko(q.s.k)}<span>${q.s.w}</span></div>`:'':`<div class="ms">${x.live?'zatiaľ nenamerané':'nenamerané'}</div>`;

  /* Na Zdraví je akcent neutrálny: farba tu znamená iba stav (inak by sa v noci oranžová a pri nízkom slnku hnedá plietla s „pozor“). */
  const CSS=`
.zd,.zs{--gold:var(--ivory)} .zd .ch{--gold:var(--ash)}
.zd section.today{border-top:0;padding-top:20px}
.zd .msg .cap,.zs .cap{display:flex;align-items:center;gap:9px;font-size:12.5px;color:var(--ash);margin-bottom:8px}
.zd .msg .cap::before,.zs .cap::before{content:"";width:5px;height:5px;background:var(--ash);transform:rotate(45deg);flex:none}
.zd h3 small{font-size:14px;font-weight:400;color:var(--ash);margin-left:6px}
.ver{display:flex;align-items:center;gap:14px}
.zd .ver{margin:0 0 20px}
.ver .vi{flex:none;width:52px;height:52px;border-radius:50%;background:var(--c,var(--ash));color:var(--onacc);display:grid;place-items:center}
.ver .vi .ik{width:30px;height:30px;stroke-width:2.1}
.ver b{display:block;font-size:28px;font-weight:400;line-height:1.15;letter-spacing:.1px;color:var(--c,var(--ivory))}
.ver .y{display:block;font-size:15px;line-height:1.4;margin-top:4px;color:var(--ivory)}
.zd .msg .big{font-size:21px;font-weight:400;line-height:1.3;letter-spacing:.2px;margin-bottom:8px;overflow-wrap:anywhere}
.zd .now{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.mt{position:relative;padding:12px 0 14px;min-width:0;border-top:1px solid var(--hair);isolation:isolate}
.mt.wide,.mt.last{grid-column:1/-1}
.mt .mk{font-size:14px;color:var(--ash);line-height:18px}
.mt .mv{font-size:38px;font-weight:300;line-height:1.15;white-space:nowrap;color:var(--c,var(--ivory))}
.mt .mv.no{color:var(--ash)} .mt .mv small{font-size:15px;font-weight:400;color:var(--ash);margin-left:4px}
.mt .ms{display:flex;align-items:flex-start;gap:6px;font-size:14px;line-height:18px;color:var(--ash);min-height:18px}
.mt .ms .ik{width:18px;height:18px;flex:none;margin:0} .mt.k-ok .ms{color:var(--c)}
.mt .mb{font-size:12.5px;line-height:16px;color:var(--ash);margin-top:7px}
.sc{position:relative;height:16px;margin-top:9px}
.sc::before{content:"";position:absolute;left:0;right:0;top:7px;height:2px;border-radius:1px;background:var(--ash);opacity:.4}
.sc i{position:absolute;top:4px;height:8px;border-radius:4px;background:var(--ash);opacity:.65}
.sc b{position:absolute;top:0;width:16px;height:16px;margin-left:-8px;border-radius:50%;background:var(--c,var(--ivory));border:3px solid var(--black)}
/* odchýlka: podfarbená plocha, veľké číslo a plný štítok so slovom */
.mt.k-warn,.mt.k-bad{border-top:0;border-radius:14px;padding:13px 14px 14px;background:var(--dial)}
.mt.k-warn::before,.mt.k-bad::before{content:"";position:absolute;inset:0;border-radius:14px;background:var(--c);opacity:.13;z-index:-1}
.mt:is(.k-warn,.k-bad) .mk{color:var(--ivory)}
.mt:is(.k-warn,.k-bad) .ms{display:inline-flex;background:var(--c);color:var(--onacc);border-radius:14px;padding:4px 11px 4px 7px;margin-top:3px;font-weight:500}
.mt:is(.k-warn,.k-bad) .sc{margin-top:12px} .mt:is(.k-warn,.k-bad) .sc b{width:20px;height:20px;top:-2px;margin-left:-10px;border-color:var(--dial)}
.mt:is(.k-warn,.k-bad) .mb{color:var(--ivory)}
.mt.max .mk{font-size:17px;line-height:22px} .mt.max .mv{font-size:76px;line-height:.98;font-weight:300;letter-spacing:-1px;margin-bottom:6px} .mt.max .mv small{font-size:20px;letter-spacing:0;color:var(--ivory)}
.mt.max .ms{font-size:16px;line-height:20px;padding:6px 14px 6px 9px;border-radius:16px} .mt.max .ms .ik{width:20px;height:20px}
.mt.sp{display:flex;align-items:center;gap:20px} .mt.sp .t{flex:1;min-width:0} .mt.sp .mk{font-size:15px;margin-bottom:4px} .mt.sp .ms{font-size:15px}
.zd-dial{flex:0 0 132px;width:132px;height:132px;display:block;overflow:visible}
.zd-dial text{font-family:inherit}
.mt.sp{flex-wrap:wrap} .mt.sp .t{flex:1 1 0;min-width:0}
.fz{flex:1 0 100%;display:grid;grid-template-columns:repeat(3,auto);justify-content:space-between;gap:8px 14px;font-size:14px;color:var(--ash)}
.fz span{display:grid;grid-template-columns:auto 1fr;column-gap:8px;align-items:center} .fz i{width:11px;height:11px;border-radius:50%}
.fz b{grid-column:2;font-weight:400;font-size:18px;color:var(--ivory);line-height:1.2} .fz small{grid-column:1/-1;font-size:12.5px;line-height:1.4}
.zd .su{font-size:15px;line-height:1.45;margin-bottom:14px}
.zd .tr{display:flex;justify-content:space-between;align-items:baseline;gap:14px;padding:11px 0;border-top:1px solid var(--hair)}
.zd .tr b{display:block;font-weight:400;font-size:16px}
.zd .tr span{font-size:13px;color:var(--ash);line-height:1.4}
.zd .tr .q{font-size:14px;color:var(--ivory);white-space:nowrap;text-align:right}
.zd .none{display:flex;flex-direction:column;align-items:center;gap:22px;text-align:center;padding:52px 20px 40px;max-width:360px;margin:0 auto}
.st .zlink{display:block;margin-top:10px;font-size:14px;min-height:44px;color:var(--ivory);text-decoration:underline;text-decoration-color:var(--ash);text-underline-offset:4px}
/* pás s upozornením: plná farba a na nej tmavý (cez deň svetlý) text */
.nb{border-radius:16px;padding:18px 18px 16px;margin-top:18px;background:var(--dial);color:var(--ivory)}
.nb.plny{background:var(--warn);color:var(--onacc);--ivory:var(--onacc);--ash:var(--onacc);--hair:var(--onacc)}
.nb.mierny{box-shadow:inset 0 0 0 2px var(--warn)} .nb.mierny .h .ik{color:var(--warn)} .nb.pokoj{box-shadow:inset 0 0 0 1.5px var(--ash)}
.nb .h{display:flex;align-items:center;gap:12px;font-size:25px;font-weight:400;line-height:1.15;letter-spacing:.1px} .nb .h .ik{flex:none;width:38px;height:38px;stroke-width:1.8}
.nb .d{font-size:19px;font-weight:500;line-height:1.3;margin-top:12px}
.nb p{font-size:15.5px;line-height:1.45;margin-top:8px} .nb p b{font-weight:500}
.nb .q{font-size:14px;margin:14px 0 8px;font-weight:500}
.nb .hs{padding:0} .nb .hb{gap:6px} .app .nb .hb button{padding:0 9px;font-size:13.5px} .app .nb.plny .hs button.on{background:var(--onacc);color:var(--warn);border-color:var(--onacc)}
.st .nb .nt{display:block;min-height:44px;margin-top:8px;font-size:14px;line-height:1.35;text-align:left;text-decoration:underline;text-underline-offset:3px}
/* karty sa riadia šírkou svojho stĺpca, nie stránky */
.zd section.today{container-type:inline-size;container-name:td}
@container td (min-width:680px){
  .zd .now{grid-template-columns:repeat(12,minmax(0,1fr));gap:14px 18px}
  .mt{grid-column:span 3} .mt.wide{grid-column:span 6} .mt.sp.solo{grid-row:span 2}
  .now.dv .mt:not(.wide){grid-column:span 4}
  .mt.sp{gap:26px} .zd .now .zd-dial{flex-basis:148px;width:148px;height:148px}
}
@container st (min-width:640px){
  .ver b{font-size:32px}
  .nb{padding:22px 26px 20px} .nb .g{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:0 36px} .nb .q{margin-top:2px}
}
@container st (min-width:860px){.zd section.msg{border-top:0} .zd section.msg,.zd section.today{padding-top:4px} .nb{margin:0 0 24px}}
.zs .ver{width:100%;text-align:left;min-height:52px;margin:10px 0 14px} .zs .ver b{font-size:22px} .zs .ver .vi{width:42px;height:42px} .zs .ver .vi .ik{width:24px;height:24px}
.zs .nbs{display:block;width:100%;text-align:left;border-radius:14px;padding:14px 16px;margin:8px 0 16px;background:var(--warn);color:var(--onacc)}
.zs .nbs .h{display:flex;gap:10px;align-items:center;font-size:19px;line-height:1.2} .zs .nbs .h .ik{width:28px;height:28px;flex:none} .zs .nbs .y{display:block;font-size:15px;font-weight:500;line-height:1.35;margin-top:7px}
.zs .nbs.mierny,.zs .nbs.pokoj{background:none;color:var(--ivory);box-shadow:inset 0 0 0 1.5px var(--warn)} .zs .nbs.pokoj{box-shadow:inset 0 0 0 1.5px var(--ash)} .zs .nbs.mierny .ik{color:var(--warn)}
.zs .big{font-size:17px;line-height:1.35;margin-bottom:4px;overflow-wrap:anywhere}
.zs .tx2{font-size:15px;line-height:1.5;color:var(--ash);white-space:pre-wrap;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;overflow:hidden}
.zs .bd2{display:block;width:100%;text-align:left;padding:8px 0 0;margin-bottom:20px}
.zs .rw{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:11px 0;border-top:1px solid var(--hair)}
.zs .rw>span{font-size:15px} .zs .rw small{display:flex;align-items:center;gap:5px;font-size:13px;color:var(--c,var(--ash));line-height:1.4} .zs .rw small .ik{width:15px;height:15px}
.zs .rw em{font-style:normal;font-size:24px;font-weight:300;white-space:nowrap;color:var(--c,var(--ivory))} .zs .rw em i{font-style:normal;font-size:13px;color:var(--ash)}
.zs .fr{font-size:12.5px;color:var(--ash);padding:12px 0 8px}
.zs .nic{font-size:15px;color:var(--ash);line-height:1.5;border-top:1px solid var(--hair);padding-top:12px}
@media(hover:hover){.zs .bd2:hover .big,.st .zlink:hover{text-decoration:underline}}
@media(prefers-reduced-motion:no-preference){.zd-dial.in .arc{animation:zdarc .9s cubic-bezier(.2,.8,.2,1)}@keyframes zdarc{from{stroke-dasharray:0 400}}}
`;
  function css(){U.ensureCss();if(document.getElementById('zd-css'))return;const s=document.createElement('style');s.id='zd-css';s.textContent=CSS;document.head.appendChild(s)}

  /* ---------- časti stránky ---------- */
  const nadpis=(x,t)=>x.live?`Dnes <small>${U.long(t)}</small>`:'Naposledy '+kedy(x.d,t);
  const POZN='Porovnanie so zvykom pribudne po 7 dňoch s hodinkami.',ZVYK='„Bežne“ znamená u teba za posledné 4 týždne.';
  function msgHTML(s,t){
    if(!s)return '<section class="msg" style="order:2"><div class="muted">Claude dnes ešte nič nenapísal.</div></section>';
    return `<section class="msg" style="order:2"><div class="cap">Claude, ${kedy(s.d,t)}</div>${s.t?`<div class="big">${esc(s.t)}</div>`:''}${s.b?`<div class="rev">${esc(s.b)}</div>`:''}</section>`;
  }
  function todayHTML(m,anim){
    const x=m.x,at=m.at&&st.cb.when?`Hodinky naposledy ${esc(st.cb.when(m.at))}.`:'';
    if(!x)return `<section class="today"><h3>Dnes</h3><div class="muted">Posledné údaje z hodiniek sú z ${U.dm(m.last)}</div></section>`;
    const o=udaje(m.gar,x,m.n),top=o.dev[0]; // najvýraznejšia odchýlka je prvá a najväčšia
    const F=fazy(x.g),sp=q=>`<div class="mt sp wide ${q.s.k?'k-'+q.s.k:''} ${!top||top===q?'solo':''}">${dial(q.v,q.s.k,anim?'in':'',F)}<div class="t"><div class="mk">Spánok</div>
        ${q.v?q.s.w?slovo(q,x):`<div class="ms">spal si ${hm(q.v)}</div>`:`<div class="ms">${x.live?'Dnešný spánok hodinky zatiaľ nemajú.':'Hodinky ho nenamerali.'}</div>`}${stupnica(q)}<div class="mb">${hranice(q)}</div></div>${fazyHTML(F,x.g)}</div>`;
    const num=(q,c)=>`<div class="mt ${c||''} ${q.s.k?'k-'+q.s.k:''}"><div class="mk">${q.n}</div><div class="mv ${q.v?'':'no'}">${q.t||'–'}${q.v&&q.unit?`<small>${q.unit}</small>`:''}</div>${slovo(q,x)}${stupnica(q)}<div class="mb">${hranice(q,x.live)}</div></div>`;
    const hero=top&&top!==o.sp?top:null,rest=o.nums.filter(q=>q!==hero).sort((a,b)=>(o.dev.includes(b)?1:0)-(o.dev.includes(a)?1:0));
    return `<section class="today" style="order:1"><h3>${nadpis(x,m.t)}</h3>${o.ver?verHTML(o.ver):''}<div class="now ${hero?'dv':''}">${hero?num(hero,'wide max'):''}${sp(o.sp)}${rest.map((q,i)=>num(q,hero&&i===2?'last':'')).join('')}</div>
      <div class="fresh">${[o.usual?ZVYK:'',o.learn?POZN:'',at].filter(Boolean).join(' ')}</div></section>`;
  }
  const verHTML=v=>`<div class="ver ${v.k?'k-'+v.k:''}">${v.k?`<span class="vi">${U.iko(v.k)}</span>`:''}<span><b>${v.t}</b><span class="y">${esc(v.why)}</span></span></div>`;
  /* pás úplne hore: upozornenie, jeho miernejšia podoba alebo pokojný stav, keď je chorý. Nikdy nie diagnóza. */
  function pas(n,t){
    if(!n.stav)return '';
    const ask=`<div><div class="q">Ako sa cítiš?</div>${st.cb.pocit?st.cb.pocit():''}</div>`,kedy=n.den&&n.den!==t?'Včera: ':'',why=n.dovody.length?`<div class="d">${kedy}${kedy?dovody(n).replace(/^./,c=>c==='B'?c:c.toLowerCase()):dovody(n)}</div>`:'';
    const rod=n.rodic?'<p><b>Povedz o tom rodičom.</b></p>':'';
    if(n.stav==='chory')return `<div class="nb pokoj" role="status"><div class="h">${U.iko('pokoj')}<span>Si chorý, oddychuj</span></div><div class="g"><div><p>Dnes netreba nič doháňať. Pi, spi a úlohy pokojne nechaj na potom.</p>${rod}</div>${ask}</div></div>`;
    const m=n.stav==='mierny';
    return `<div class="nb ${m?'mierny':'plny'}" role="status"><div class="h">${U.iko('warn')}<span>${m?'Cítiš sa dobre, len to sleduj':'Telo hlási niečo nezvyčajné'}</span></div><div class="g"><div>${why}
      <p>Môže to byť nábeh na chorobu, ale aj ťažký tréning alebo krátka noc.</p><p>Pomôže ľahší deň, veľa vody a skorší spánok.</p>${rod}</div><div>${ask}${st.cb.ntf?'<button type="button" class="nt" data-a="ntf">Chceš to vedieť aj bez otvorenia? Zapni upozornenia</button>':''}</div></div></div>`;
  }
  /* výpis dňa má navyše stres a kroky, ktoré v grafe nie sú */
  function fakty(r){const m=st.m,F=U.fact;
    const fz=r.g&&fazy(r.g);return [U.fSleep(m,r),...(fz?[['Fázy spánku',fz.map(q=>q.n.replace(/^[HĽ]/,c=>c.toLowerCase())+' '+U.hc(q.v)).join(', '),'']]:[]),F(m,'tep','Pokojový tep','nenameraný',g=>g.tep+' /min')(r),F(m,'stres','Stres','nenameraný')(r),
      F(m,'bbMax','Body Battery','nenameraná',g=>(g.bbMin?g.bbMin+' až ':'najviac ')+g.bbMax)(r),F(m,'kroky','Kroky','nenamerané')(r),U.fTrain(r),U.fZdr(r)]}
  function trendHTML(m,W){
    const L=(f,o)=>U.lane(m,f,{lab:nf,...o}),any=m.rows.some(r=>r.g||r.zs);
    return `<section style="order:3"><h3>Vývoj</h3>${U.head(st,m.p)}<div style="height:14px"></div>${any?U.dayChart(m,W,st,[U.sleepLane(m),
      L('tep',{t:'Pokojový tep',k:'dots',h:56,span:14}),L('stres',{t:'Stres',k:'dots',h:56,span:34}),
      L('bbMax',{t:'Body Battery, od najnižšej po najvyššiu',k:'range',h:60,lo:r=>r.g&&r.g.bbMin||null}),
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
    return `<section style="order:4"><h3>Posledné tréningy</h3>${sucet(m)}${all.length?all.slice(0,6).map(x=>`<div class="tr"><div><b>${U.cap(U.sport(x.typ))}</b><span>${x.d===m.t?'dnes':x.d===add(m.t,-1)?'včera':U.long(x.d)}${x.c?' o '+x.c:''}</span></div>
      <div class="q">${[x.min?hm(x.min):'',x.km?nf(x.km,1)+' km':''].filter(Boolean).join(', ')}</div></div>`).join('')
      :`<div class="muted">${known?'Keď si zapneš tréning na hodinkách, objaví sa tu.':'Tréningy hodinky zatiaľ neposlali.'}</div>`}</section>`;
  }

  function paint(){
    const el=st.el;if(!el||!el.isConnected)return;
    css();st.w=el.clientWidth;
    const t=U.today(),gar=U.garminDays(st.cb.garmin),p=U.span(st.mode==='w'?7:30,st.off,t),s=sprava(st.S,t),pz=U.pocity(st.S);
    const m=st.m={t,gar,p,at:st.cb.garmin&&+st.cb.garmin.at||0,x:teraz(gar,t),n:nab(st.S,gar,t),rows:p.days.map(d=>({d,g:gar.get(d)||null,zs:U.pocit(pz.get(d)),pr:U.priznaky(pz.get(d)),today:d===t})),
      link:r=>`<button type="button" class="zlink" data-a="day" data-d="${r.d}">${r.zs?'Upraviť':'Doplniť'}, ako ${r.today?'sa cítiš':'si sa cítil'}</button>`};
    const mer=m.rows.filter(r=>r.g);m.def=mer.length?mer[mer.length-1].d:''; // bez výberu ukáž posledný deň s údajmi
    const last=[...gar.keys()].filter(d=>d<=t).sort().pop();m.last=last;
    const W=U.widths(el),anim=st.anim;st.anim=false;
    if(!last){el.innerHTML=`<div class="st zd">${pas(m.n,t)}${s?msgHTML(s,t):''}<div class="none">${dial(0)}<div class="muted">${st.cb.on?'Hodinky zatiaľ neposlali žiadne údaje.':'Údaje z hodiniek sa ukážu, keď v Nastaveniach zapneš synchronizáciu.'}</div></div></div>`;el.onclick=null;return}
    /* na mobile idú najprv čísla, potom správa (poradie určuje order); na počítači je správa v pravom stĺpci */
    el.innerHTML=`<div class="st zd">${pas(m.n,t)}<div class="cols"><div class="col">${todayHTML(m,anim)}${trendHTML(m,W)}</div>
      <div class="col">${msgHTML(s,t)}${trainHTML(m)}</div></div></div>`;
    U.wire(el,st,paint,fakty,(ev,a,b)=>{if(a==='day')st.cb.openDay(b.dataset.d);else if(a==='ntf')st.cb.openNtf()});
  }

  /* jeden farebný riadok do Úloh: upozornenie, alebo únava. Inak null, bežný deň nič nehlási. */
  function riadok(S,G){
    const t=U.today(),gar=U.garminDays(G),n=nab(S,gar,t);
    if(n.stav==='poplach'||n.stav==='mierny')return {k:'warn',plny:n.stav==='poplach',t:n.stav==='mierny'?'Cítiš sa dobre, len to sleduj':'Telo hlási niečo nezvyčajné',s:(n.den===t?'':'Včera: ')+dovody(n)};
    const x=teraz(gar,t),v=x&&udaje(gar,x,n).ver;
    return v&&v.k==='bad'?{k:'bad',t:v.t,s:v.why}:null;
  }

  /* stĺpec na počítači pri Dnes */
  function side(el,S,cb){
    const t=U.today(),s=sprava(S,t),gar=U.garminDays(cb.garmin),x=teraz(gar,t),n=nab(S,gar,t);
    if(!s&&!x&&!n.stav){el.innerHTML='';return false}
    css();const o=x&&udaje(gar,x,n);let h='<h2 class="colh">Zdravie<button data-z>Celé zdravie</button></h2><div class="zs">';
    if(n.stav)h+=`<button class="nbs ${n.stav==='chory'?'pokoj':n.stav}" data-z><span class="h">${U.iko(n.stav==='chory'?'pokoj':'warn')}<span>${n.stav==='chory'?'Si chorý, oddychuj':n.stav==='mierny'?'Cítiš sa dobre, len to sleduj':'Telo hlási niečo nezvyčajné'}</span></span>${n.stav!=='chory'?`<span class="y">${n.den===t?'':'Včera: '}${dovody(n)}</span>`:''}</button>`;
    if(o&&o.ver)h+=verHTML(o.ver);
    if(s)h+=`<button class="bd2" data-z><span class="cap">Claude, ${kedy(s.d,t)}</span>${s.t?`<span class="big" style="display:block">${esc(s.t)}</span>`:''}${s.b?`<span class="tx2">${esc(U.tight(s.b))}</span>`:''}</button>`;
    if(o){const row=q=>`<div class="rw ${q.s.k?'k-'+q.s.k:''}"><span>${q.n}${q.s.w?`<small>${U.iko(q.s.k)}${q.s.w}</small>`:''}</span><em>${q.t}${q.unit?` <i>${q.unit}</i>`:''}</em></div>`;
      /* spánok, Body Battery a tep vždy, ostatné iba keď je mimo; odchýlky prvé */
      const rows=[...o.dev,...[o.sp,...o.nums].filter(q=>!o.dev.includes(q)&&['spanok','bbMax','tep'].includes(q.f))].filter(q=>q.v).map(row).join('');
      h+=(x.live?'':`<div class="fr">${nadpis(x,t)}</div>`)+(rows||`<div class="nic">${x.live?'Dnešný spánok a tep hodinky zatiaľ nemajú.':'Spánok a tep hodinky nenamerali.'}</div>`)}
    el.innerHTML=h+'</div>';
    el.onclick=e=>{if(e.target.closest('[data-z]'))cb.open()};
    return true;
  }
  root.Zdravie={render:(el,S,cb)=>{U.mount(st,el,S,cb,paint)},side,dnes,nabeh,riadok,anim(){st.anim=true}};
})(typeof self!=='undefined'?self:globalThis);
