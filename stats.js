/* Prehľad: týždeň/mesiac, grafy bez knižníc (HTML + SVG), farby iba cez CSS premenné.
   Stats.render(el,S,{openNote(note),openDay(ymd),garmin:{at,dni},when(ts)})
   Stats.u sú spoločné časti (dátumy, čistenie údajov z hodiniek, graf po dňoch), používa ich aj zdravie.js */
(function(root){
  const MOODS=['zlý','horší','v pohode','dobrý','skvelý'];
  const WD=['pondelok','utorok','streda','štvrtok','piatok','sobota','nedeľa'];
  const WS=['Po','Ut','St','Št','Pi','So','Ne'];
  const MN=['január','február','marec','apríl','máj','jún','júl','august','september','október','november','december'];
  const MS=['jan','feb','mar','apr','máj','jún','júl','aug','sep','okt','nov','dec'];
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pl=(n,a,b,c)=>n===1?a:n>1&&n<5?b:c;
  const tasksW=n=>n+' '+pl(n,'úloha','úlohy','úloh');
  const daysW=n=>n+' '+pl(n,'deň','dni','dní');
  const RE=/^\d{4}-\d{2}-\d{2}$/;
  const p2=n=>String(n).padStart(2,'0');
  /* dátumy ako reťazce YYYY-MM-DD, počítané v UTC, takže letný čas nič nerozbije */
  const toU=d=>{const a=d.split('-');return Date.UTC(+a[0],a[1]-1,+a[2])};
  const fromU=u=>new Date(u).toISOString().slice(0,10);
  const add=(d,n)=>fromU(toU(d)+n*864e5);
  const dow=d=>(new Date(toU(d)).getUTCDay()+6)%7; // 0 = pondelok
  const dm=d=>{const a=d.split('-');return (+a[2])+'. '+(+a[1])+'.'};
  const long=d=>WD[dow(d)]+' '+dm(d);
  const nf=(v,d)=>v.toLocaleString('sk',{minimumFractionDigits:d||0,maximumFractionDigits:d||0});
  const hm=v=>(v>=60?Math.floor(v/60)+' h':'')+(v>=60&&v%60?' ':'')+(v%60||!v?v%60+' min':'');
  const hc=v=>Math.floor(v/60)+':'+p2(v%60);
  const tight=b=>b.trim().replace(/\s*\n\s*/g,'\n'); // ukážka textu bez prázdnych riadkov
  const cap=t=>t.charAt(0).toUpperCase()+t.slice(1);
  /* druhy tréningov z hodiniek, neznámy sa ukáže ako „tréning“ */
  const SPORT=[[/running/,'beh'],[/cycling|biking/,'bicykel'],[/strength/,'posilňovanie'],[/basketball/,'basketbal'],[/walking/,'chôdza'],[/hiking/,'turistika'],
    [/swimming/,'plávanie'],[/soccer|football/,'futbal'],[/tennis/,'tenis'],[/skiing|snowboard/,'lyžovanie'],[/yoga/,'joga'],[/cardio|hiit/,'kardio']];
  const sport=t=>(SPORT.find(x=>x[0].test(t))||[0,'tréning'])[1];
  const clampMood=m=>{m=Math.round(+m);return m>=1&&m<=5?m:0};

  const TWO=860,GAP=56,SIDE=360; // dva stĺpce od tejto šírky, medzera, pravý stĺpec
  /* stav prežije prekreslenie */
  const st={mode:'w',off:0,el:null,S:null,cb:null,ro:null,w:0};

  function today(){return window.Seria?Seria.ymd(Date.now()):fromU(Date.now())}

  /* kalendárny týždeň s dňom d, patrí mu nedeľné hodnotenie */
  function weekOf(d){const start=add(d,-dow(d));return {start,end:add(start,6)}}
  const monthEnd=k=>{const a=k.split('-');return fromU(Date.UTC(+a[0],+a[1],0))};
  /* posledných n dní, off = o koľko takých okien dozadu */
  function span(n,off,t){const end=add(t,off*n),days=[];for(let i=n-1;i>=0;i--)days.push(add(end,-i));return {start:days[0],end,days}}
  function label(p){
    const a=p.start.split('-'),b=p.end.split('-');
    return (+a[2])+'. '+(a[1]!==b[1]?(+a[1])+'. ':'')+'– '+(+b[2])+'. '+(+b[1])+'. '+b[0];
  }

  const objs=a=>Array.isArray(a)?a.filter(x=>x&&typeof x==='object'):[];
  const txt=v=>typeof v==='string'?v.trim():typeof v==='number'?String(v):'';
  function safeDays(S){
    let m;try{m=Seria.days(S)}catch(e){m=new Map()}
    const out=new Map();
    m.forEach((v,k)=>{if(RE.test(k))out.set(k,{n:Math.max(0,Math.min(999,Math.floor(+v.n)||0)),j:!!v.j,mood:clampMood(v.mood)})});
    return out;
  }
  /* denné súčty z hodiniek; chýbajúce číslo = nenamerané, nikdy nie nula */
  const GF=['spanok','kroky','tep','stres','bbMax','bbMin'];
  function garminDays(G){
    const out=new Map(),d=G&&G.dni;if(!d||typeof d!=='object')return out;
    Object.keys(d).forEach(k=>{const q=d[k];if(!RE.test(k)||!q||typeof q!=='object')return;
      const o={};GF.forEach(f=>{o[f]=Number.isFinite(q[f])&&q[f]>0?Math.round(q[f]):0});
      o.tr=Array.isArray(q.tr)?objs(q.tr).map(t=>({typ:String(t.typ||''),c:/^\d\d?:\d\d$/.test(t.c)?t.c:'',min:Number.isFinite(t.min)&&t.min>0?Math.round(t.min):0,km:Number.isFinite(t.km)&&t.km>0?t.km:0})):null;
      out.set(k,o)});
    return out;
  }
  /* vlastný zvyk: medián predošlých 28 dní pred dňom d (bez neho), aspoň 7 nameraných dní, inak 0 */
  function habit(gar,f,d){
    const v=[];for(let i=1;i<=28;i++){const g=gar.get(add(d,-i));if(g&&g[f])v.push(g[f])}
    if(v.length<7)return 0;v.sort((a,b)=>a-b);const h=v.length>>1;
    return Math.round(v.length%2?v[h]:(v[h-1]+v[h])/2);
  }
  /* zvyk pre zobrazené obdobie: dnešok je nedokončený, preto sa končí najneskôr včerajškom */
  const until=m=>m.p.end<m.t?add(m.p.end,1):m.t;
  const sum=(map,days)=>days.reduce((s,d)=>s+(map.get(d)?map.get(d).n:0),0);

  function model(mode,off,S,G){
    S={tasks:objs(S&&S.tasks),journal:objs(S&&S.journal),notes:objs(S&&S.notes)};
    const len=mode==='w'?7:30,t=today(),map=safeDays(S),gar=garminDays(G),p=span(len,off,t);
    const cur=sum(map,p.days),before=sum(map,span(len,off-1,t).days);
    let jn=0,msum=0,mc=0;
    const rows=p.days.map(d=>{const v=map.get(d)||{n:0,j:false,mood:0};
      if(v.j)jn++;if(v.mood){msum+=v.mood;mc++}
      return {d,n:v.n,j:v.j,mood:v.mood,g:gar.get(d)||null,today:d===t}});
    let info={n:0,best:0};try{info=Seria.info(S)}catch(e){}
    // hodnotenia od Claude: týždeň patrí tam, kde je jeho nedeľa, mesiac tam, kde sa s obdobím prekrýva; inak posledné staršie
    let review=null,anyReview=false,old=null;
    S.notes.forEach(n=>{if(typeof n.id!=='string')return;
      const m=(mode==='w'?/^r-(\d{4}-\d{2}-\d{2})$/:/^rm-(\d{4}-\d{2})$/).exec(n.id);
      if(/^rm?-\d/.test(n.id))anyReview=true;if(!m)return;
      const key=m[1],from=mode==='w'?key:key+'-01',to=mode==='w'?key:monthEnd(key);if(from>p.end)return;
      if(to>=p.start){if(!review||key>review.key)review={key,n}}
      else if(!old||key>old.key)old={key,n}});
    // čo sa podarilo
    const wins=(Array.isArray(S&&S.journal)?S.journal:[]).filter(e=>e&&typeof e.d==='string'&&RE.test(e.d)&&e.d>=p.start&&e.d<=p.end&&txt(e.ok))
      .sort((a,b)=>a.d<b.d?1:a.d>b.d?-1:0).slice(0,7);
    return {t,map,gar,at:G&&+G.at||0,p,len,cur,before,rows,jn,avg:mc?msum/mc:0,mc,info,review:review||(off===0?old:null),anyReview,wins,
      hasData:rows.some(r=>r.n)};
  }

  /* ---------- CSS ---------- */
  const CSS=`
.st{container-type:inline-size;container-name:st;color:var(--ivory)}
.st *{box-sizing:border-box}
.st button{background:none;border:0;padding:0;margin:0;font:inherit;color:inherit;cursor:pointer;-webkit-appearance:none;appearance:none}
.st section{border-top:1px solid var(--hair);padding:20px 0 26px;min-width:0}
.st h3{font-size:18px;font-weight:300;line-height:24px;margin-bottom:14px;letter-spacing:.2px}
.st .hd{display:flex;align-items:center;justify-content:space-between;gap:4px 10px;flex-wrap:wrap}
.st .seg{display:inline-flex;gap:18px}
.st .seg button{position:relative;font-size:15px;color:var(--ash);min-height:44px;transition:color .25s}
.st .seg button[aria-pressed=true]{color:var(--ivory)}
.st .seg button[aria-pressed=true]::after{content:"";position:absolute;left:50%;bottom:5px;width:5px;height:5px;background:var(--gold);transform:translateX(-50%) rotate(45deg)}
.st .nav{display:flex;align-items:center}
.st .nav .lb{min-width:108px;text-align:center;font-size:14px;color:var(--ash);white-space:nowrap}
.st .nav button{width:44px;height:44px;color:var(--ivory);display:grid;place-items:center}
.st .nav button:last-child{margin-right:-13px}
.st .nav button:disabled{opacity:.25;cursor:default}
.st .nav svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.st .nums{display:grid;grid-template-columns:1fr 1fr;column-gap:24px}
.st .num{border-top:1px solid var(--hair);padding:12px 0 16px;min-width:0}
.st .num .k{font-size:13px;color:var(--ash);line-height:18px}
.st .num .v{font-size:27px;font-weight:300;line-height:36px;white-space:nowrap}
.st .num .v small{font-size:14px;line-height:1;margin-left:-2px;color:var(--ash);font-weight:400}
.st .num .v.no{color:var(--ash)}
.st .num .s{font-size:13px;color:var(--ash);line-height:1.35}
.st .ch{position:relative;width:100%;touch-action:manipulation}
.st .ch svg{display:block;width:100%;height:auto;overflow:visible}
.st .ch .hit,.st .ch .hit.on{position:absolute;top:18px;min-width:0;min-height:0;margin:0;padding:0;border-radius:6px;box-shadow:none}
.st .ch .hit:focus-visible,.st .ch .hit.on{background:var(--track)}
@media(hover:hover){.st .ch .hit:hover{background:var(--track)}}
.st .tip{position:absolute;z-index:3;pointer-events:none;background:var(--raise);color:var(--ivory);border:1px solid var(--hair);border-radius:8px;padding:6px 9px;font-size:13px;line-height:1.3;white-space:nowrap;transform:translate(-50%,-100%)}
.st .tip b{font-weight:500}
.st .tip span{color:var(--ash)}
.st .day{margin-top:14px}
.st .day .t{font-size:16px;margin-bottom:2px;display:flex;align-items:center;justify-content:space-between}
.st .day dl{display:grid;grid-template-columns:1fr 1fr;gap:10px 24px;margin:0}
.st .day dt{font-size:12.5px;color:var(--ash);line-height:1.35}
.st .day dd{margin:0;font-size:15px;line-height:1.35;overflow-wrap:anywhere}
.st .day dd.no{color:var(--ash)}
.st .fresh{font-size:12.5px;color:var(--ash);margin-top:14px;line-height:1.45}
.st .lnk{padding:10px 0;border-top:1px solid var(--hair);font-size:15px;line-height:1.45}
.st .lnk:first-of-type{border-top:0;padding-top:0}
.st .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.st text{font-family:inherit;fill:var(--ash)}
.st text.hot{fill:var(--ivory);paint-order:stroke;stroke:var(--black);stroke-width:3px;stroke-linejoin:round}
.st .heat rect{cursor:pointer}
.st .legend{display:flex;align-items:center;gap:6px;justify-content:flex-end;font-size:12px;color:var(--ash);margin-top:8px}
.st .legend i{width:11px;height:11px;border-radius:3px;background:var(--hair);display:inline-block}
.st .rev{white-space:pre-wrap;overflow-wrap:anywhere;font-size:16px;line-height:1.5}
.st .rev.cut{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:6;overflow:hidden}
.st .rev-t{font-size:16px;margin-bottom:6px;line-height:1.35;overflow-wrap:anywhere}
.st .cap{font-size:12.5px;color:var(--ash);margin-bottom:6px}
.st .read{max-width:640px}
.st .muted{color:var(--ash);font-size:15px;line-height:1.5}
.st .link{color:var(--gold);font-size:14px;min-height:44px}
.st .win{display:flex;gap:12px;align-items:baseline;width:100%;text-align:left;padding:11px 0;border-top:1px solid var(--hair)}
.st .win:first-of-type{border-top:0;padding-top:0}
.st .win .d{flex:none;width:106px;font-size:13px;color:var(--ash)}
.st .win .x{flex:1;min-width:0;font-size:15px;line-height:1.4;overflow-wrap:anywhere}
.st .col{display:contents}
.st .cols{display:flex;flex-direction:column}
@container st (min-width:640px){.st .day dl{grid-template-columns:repeat(3,1fr)}.st .nums.x4{grid-template-columns:repeat(4,1fr)}.st .day dl.x4{grid-template-columns:repeat(4,1fr)}}
/* počítač: vľavo grafy, vpravo slová; rovnaké stĺpce má Prehľad aj Zdravie (rozmery pozná aj widths) */
@container st (min-width:${TWO}px){
  .st .cols{display:grid;grid-template-columns:minmax(0,1fr) ${SIDE}px;column-gap:${GAP}px;align-items:start}
  .st .col{display:block;min-width:0}
  .st .nums.x4{margin-top:4px}
  .st .nums.x4{grid-template-columns:repeat(3,minmax(0,1fr)) ${SIDE+GAP-24}px} .st .nums.x4 .num:last-child{margin-left:${GAP-24}px}
  .st h3{font-size:20px;margin-bottom:16px}
  .st section{padding:24px 0 34px}
}
@media(hover:hover){.st .link:hover,.st .win:hover .x{color:var(--gold)}.st .nav button:not(:disabled):hover,.st .seg button:hover{color:var(--gold)}}
@media(prefers-reduced-motion:no-preference){.st .tip{animation:stin .12s ease-out}@keyframes stin{from{opacity:0}to{opacity:1}}}
`;
  function ensureCss(){if(document.getElementById('st-css'))return;const s=document.createElement('style');s.id='st-css';s.textContent=CSS;document.head.appendChild(s)}

  /* ---------- grafy ---------- */
  const PADL=44;
  function xlabels(rows,slot,mode,y){
    // týždeň: Po..Ne; mesiac: každý n-tý podľa šírky
    const step=mode==='w'?1:slot*5>=36?5:slot*10>=36?10:15;
    let s='';
    rows.forEach((r,i)=>{
      const dn=+r.d.slice(8);
      if(mode==='w'){s+=`<text x="${PADL+slot*i+slot/2}" y="${y}" text-anchor="middle" font-size="12" class="${r.today?'hot':''}">${WS[dow(r.d)]}</text>`}
      else if(dn===1||(dn%step===0&&!rows.slice(i+1,i+3).some(q=>+q.d.slice(8)===1))){s+=`<text x="${PADL+slot*i+slot/2}" y="${y}" text-anchor="middle" font-size="11" class="${r.today?'hot':''}">${dn}</text>`}
    });
    return s;
  }
  function barPath(x,y,w,h,r){r=Math.min(r,w/2,h);return `M${x} ${y+h}V${y+r}Q${x} ${y} ${x+r} ${y}H${x+w-r}Q${x+w} ${y} ${x+w} ${y+r}V${y+h}Z`}

  const trMin=r=>r.g&&r.g.tr?r.g.tr.reduce((a,t)=>a+t.min,0):null;
  const trTxt=r=>r.g.tr.map(t=>sport(t.typ)+(t.min?' '+t.min+' min':'')+(t.km?', '+nf(t.km,1)+' km':'')).join('; ');
  const sleepOf=r=>r.g&&r.g.spanok||null;
  function sleepLane(m){const h=habit(m.gar,'spanok',until(m));
    return {t:'Spánok, noc pred daným dňom',k:'bars',h:64,v:sleepOf,min:480,lab:hc,ref:h?[h,hc(h)]:[480,'8 h'],none:'v tomto období nenameraný'}}
  const trainLane=()=>({t:'Tréningy, minúty',k:'bars',h:44,v:trMin,min:30,lab:v=>v,zero:1,none:'v tomto období nenamerané'});
  /* hodnoty jedného dňa slovom: [názov, hodnota alebo '' keď nie je, čo napísať, keď nie je] */
  const fSleep=r=>['Spánok',r.g&&r.g.spanok?hm(r.g.spanok):'','nenameraný'];
  const fTrain=r=>['Tréning',r.g&&r.g.tr&&r.g.tr.length?trTxt(r):'',r.g&&r.g.tr?'žiadny':'nenameraný'];
  function facts(m,r){
    const a=[['Nálada',r.mood?MOODS[r.mood-1]:'','nezapísaná'],['Splnené úlohy',r.n?String(r.n):'','žiadna']];
    return m.gar.size?[fSleep(r),a[0],fTrain(r),a[1]]:a;
  }
  /* deň po dni: pruhy pod sebou so spoločnou osou dní. Pruh = {t názov, h výška, k druh, v(r) hodnota alebo null = nenamerané, none text}
     bars: od nuly, min = najmenší rozsah, ref = [hodnota, popis] prerušovanej čiary; dots: body, span = najmenší rozsah;
     range: stĺpec od lo(r) po v(r) na stupnici 0 až 100; mood: nálada 1 až 5 */
  function dayChart(m,W,s,lanes,factsOf){
    const mode=s.mode,n=m.rows.length,slot=(W-PADL-2)/n,bw=Math.max(3,Math.min(mode==='w'?26:18,slot*.58)),up=mode==='w'?16:14;
    const mid=i=>PADL+slot*i+slot/2,rad=mode==='w'?4.5:Math.max(2.5,Math.min(4,slot/3));let y=0,g='';
    const val=(i,yy,t)=>{g+=`<text x="${mid(i)}" y="${yy}" text-anchor="middle" font-size="12" class="hot">${t}</text>`};
    const ref=(yy,t)=>{g+=`<line x1="${PADL}" x2="${W}" y1="${yy}" y2="${yy}" stroke="var(--ash)" stroke-width="1" stroke-dasharray="2 4" opacity=".7"/><text x="${PADL-8}" y="${yy+4}" text-anchor="end" font-size="12">${t}</text>`};
    const dots=(yOf,v)=>{let prev=null,seg='',pts='';
      v.forEach((q,i)=>{if(!q)return;const cx=mid(i),cy=yOf(q);
        if(prev&&prev.i===i-1)seg+=`<line x1="${prev.x}" y1="${prev.y}" x2="${cx}" y2="${cy}" stroke="var(--gold)" stroke-width="1" opacity=".4"/>`;
        pts+=`<circle cx="${cx}" cy="${cy}" r="${rad}" fill="var(--gold)"/>`;prev={i,x:cx,y:cy}});g+=seg+pts};
    const draw={
      bars(l,v,top,base){const big=Math.max(...v.map(x=>x||0)),max=Math.max(l.min,big,l.ref?l.ref[0]:0),best=v.indexOf(big),Y=q=>base-(base-top)*q/max;
        if(l.ref)ref(Y(l.ref[0]),l.ref[1]);
        m.rows.forEach((r,i)=>{const x=mid(i)-bw/2;
          if(v[i]===0)g+=`<rect x="${x}" y="${base-2}" width="${bw}" height="2" rx="1" fill="var(--gold)" opacity=".28"/>`; // nula má slabú čiarku, nenamerané nič
          else if(v[i]){const h=Math.max(3,base-Y(v[i]));g+=`<path d="${barPath(x,base-h,bw,h,4)}" fill="var(--gold)"/>`;
            if(mode==='w'||(!l.ref&&i===best))val(i,base-h-5,l.lab(v[i]))}})},
      dots(l,v,top,base){const a=v.filter(Boolean).concat(l.ref?[l.ref[0]]:[]),lo=Math.min(...a),hi=Math.max(...a),span=Math.max(l.span,hi-lo),mn=(lo+hi-span)/2,Y=q=>base-9-(base-9-top)*(q-mn)/span;
        if(l.ref)ref(Y(l.ref[0]),l.ref[1]);
        dots(Y,v);if(mode==='w')v.forEach((q,i)=>{if(q)val(i,Y(q)-9,l.lab(q))})},
      range(l,v,top,base){const Y=q=>base-(base-top)*Math.min(100,q)/100;if(l.ref)ref(Y(l.ref[0]),l.ref[1]);
        m.rows.forEach((r,i)=>{if(!v[i])return;const a=Math.min(l.lo(r)||v[i],v[i]),h=Math.max(4,Y(a)-Y(v[i]));
          g+=`<rect x="${mid(i)-bw/2}" y="${Y(v[i])}" width="${bw}" height="${h}" rx="${Math.min(4,bw/2,h/2)}" fill="var(--gold)"/>`;if(mode==='w')val(i,Y(v[i])-5,l.lab(v[i]))})},
      mood(l,v,top,base){const Y=q=>base-8-(base-8-top)*(q-1)/4;
        g+=`<text x="${PADL-8}" y="${Y(5)+4}" text-anchor="end" font-size="12">skvelý</text><text x="${PADL-8}" y="${Y(1)+4}" text-anchor="end" font-size="12">zlý</text>`;dots(Y,v)}
    };
    lanes.forEach(l=>{
      g+=`<text x="0" y="${y+12}" font-size="12.5">${l.t}</text>`;const v=m.rows.map(l.v),has=v.some(q=>q!=null&&q!==0)||(l.zero&&v.some(q=>q===0)),
        top=y+(has?20+up:18),base=top+(has?l.h*(W>600?1.3:1):26);
      g+=`<line x1="${PADL}" x2="${W}" y1="${base+.5}" y2="${base+.5}" stroke="var(--hair)" stroke-width="1"/>`;
      if(has)draw[l.k](l,v,top,base);else g+=`<text x="${PADL+(W-PADL)/2}" y="${(top+base)/2+4}" text-anchor="middle" font-size="13">${l.none}</text>`;
      y=base+14});
    const H=y+8,sel=pick(m,s);
    const hits=m.rows.map((r,i)=>`<button type="button" class="hit${r.d===sel?' on':''}" style="left:${PADL+slot*i}px;width:${slot}px;height:${H-12}px" data-d="${r.d}" aria-label="${esc(long(r.d)+': '+factsOf(r).map(f=>f[0]+' '+(f[1]||f[2])).join(', '))}"></button>`).join('');
    const own=lanes.some(l=>l.ref&&l.ref[1]!=='8 h');
    return `<div class="ch" style="height:${H+6}px"><svg viewBox="0 0 ${W} ${H+6}" width="${W}" height="${H+6}" aria-hidden="true">${g}${xlabels(m.rows,slot,mode,H)}</svg>${hits}</div>
      <div class="day" aria-live="polite">${dayBox(m,sel,factsOf)}</div>
      ${own?`<div class="fresh">Prerušovaná čiara ukazuje, ako to máš zvyčajne${s===st?', teda za posledné 4 týždne':''}.</div>`:''}`;
  }
  /* vybraný deň; inak m.def (deň, ktorý si zvolí stránka) alebo posledný deň obdobia */
  function pick(m,s){return m.rows.some(r=>r.d===s.sel)?s.sel:m.def||m.p.end}
  const arrow=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`,LEFT='M15 5l-7 7 7 7',RIGHT='M9 5l7 7-7 7';
  function dayBox(m,d,factsOf){
    const r=m.rows.find(x=>x.d===d),i=m.rows.indexOf(r),f=factsOf(r),b=(a,p,t,off)=>`<button type="button" data-a="${a}" aria-label="${t}" ${off?'disabled':''}>${arrow(p)}</button>`;
    return `<div class="t"><span>${esc(cap(long(r.d)))}${r.today?', dnes':''}</span><span class="nav">${b('dprev',LEFT,'Predošlý deň',!i)}${b('dnext',RIGHT,'Ďalší deň',i===m.rows.length-1)}</span></div><dl class="${f.length===4?'x4':''}">${f.map(f=>`<div><dt>${f[0]}</dt><dd class="${f[1]?'':'no'}">${esc(f[1]||f[2])}</dd></div>`).join('')}</dl>`;
  }

  /* spánok a zvyšok dňa: porovná dni po dlhšom a kratšom spánku za 90 dní. Je to súvislosť, nie príčina.
     Ukáže sa až od 14 dní a rozdiel sa tvrdí, len keď je väčší ako bežné kolísanie (2 smerodajné chyby). */
  const MIN=14;
  function links(m){
    const from=add(m.t,-90),N=[];m.gar.forEach((g,d)=>{if(g.spanok&&d>=from&&d<m.t)N.push({d,s:g.spanok,g,v:m.map.get(d)})});
    let first='9';m.map.forEach((v,d)=>{if(d<first)first=d}); // pred prvým dňom v appke úlohy nechýbali, len sa nezapisovali
    const srt=N.map(x=>x.s).sort((a,b)=>a-b),cut=srt[srt.length>>1]||0;
    const cmp=(val,least)=>{
      const P=N.map(x=>({s:x.s,y:val(x)})).filter(x=>x.y!=null),A=P.filter(x=>x.s>=cut).map(x=>x.y),B=P.filter(x=>x.s<cut).map(x=>x.y);
      if(P.length<MIN||A.length<5||B.length<5)return {n:P.length};
      const av=a=>a.reduce((x,y)=>x+y,0)/a.length,vr=a=>{const q=av(a);return a.reduce((x,y)=>x+(y-q)*(y-q),0)/(a.length-1)/a.length};
      const a=av(A),b=av(B),d=Math.abs(a-b);return {n:P.length,a,b,ok:1,sure:d>=least&&d>=2*Math.sqrt(vr(A)+vr(B))}};
    const R=[
      ['Nálada',cmp(x=>x.v&&x.v.mood||null,.3),r=>`Po dlhšom spánku máš náladu v priemere ${nf(r.a,1)} z 5, po kratšom ${nf(r.b,1)}.`],
      ['Úlohy',cmp(x=>x.d>=first?(x.v?x.v.n:0):null,.5),r=>`Po dlhšom spánku splníš v priemere ${nf(r.a,1)} úlohy za deň, po kratšom ${nf(r.b,1)}.`],
      ['Tréningy',cmp(x=>x.g.tr?+(x.g.tr.length>0):null,.15),r=>`Po dlhšom spánku trénuješ v ${nf(r.a*100)} % dní, po kratšom v ${nf(r.b*100)} %.`]];
    const no=R.filter(r=>!r[1].ok);
    if(no.length===3&&N.length<MIN)return `<div class="muted">Porovnám ti, aké máš dni po dlhšom a po kratšom spánku. Potrebujem aspoň ${MIN} dní so spánkom, zatiaľ ich je ${N.length}.</div>`;
    const dn=r=>`<span class="muted"> (${daysW(r[1].n)})</span>`,same=R.filter(r=>r[1].ok&&!r[1].sure);
    return R.filter(r=>r[1].sure).map(r=>`<div class="lnk">${esc(r[2](r[1]))}${dn(r)}</div>`).join('')+
      (same.length?`<div class="lnk muted">Medzi dlhším a kratším spánkom zatiaľ nevidno jasný rozdiel: ${same.map(r=>r[0].toLowerCase()+` (${daysW(r[1].n)})`).join(', ')}.</div>`:'')+
      no.map(r=>`<div class="lnk muted">${r[0]}: ${r[1].n<MIN?`na porovnanie treba aspoň ${MIN} dní, zatiaľ ich je ${r[1].n}`:'zatiaľ je málo dní po dlhšom alebo po kratšom spánku'}.</div>`).join('')+
      `<div class="fresh">Dlhší spánok je tu aspoň ${hm(cut)}, za posledné 3 mesiace. Je to súvislosť, nie dôkaz, že za to môže spánok.</div>`;
  }

  function heat(m,W){
    const t=m.t,narrow=W<600,gap=3;
    let cols,cell;const LW=22,top=18;
    cols=narrow?16:26;
    const avail=W-LW;cell=Math.max(8,Math.min(22,Math.floor((avail-gap*(cols-1))/cols)));
    const stepx=cols>1?(avail-cell)/(cols-1):cell+gap,stepy=cell+gap;
    const endSun=add(t,6-dow(t)),start=add(endSun,-(cols*7-1));
    let rects='',ml='',lastM=-1;
    for(let c=0;c<cols;c++){
      const cd=add(start,c*7),mo=+cd.slice(5,7);
      if(mo!==lastM&&(c===0?+cd.slice(8)<=22:true)){if(lastM!==-1||+cd.slice(8)<=22)ml+=`<text x="${LW+c*stepx}" y="11" font-size="11">${MS[mo-1]}</text>`;lastM=mo}
      for(let r=0;r<7;r++){
        const d=add(cd,r),v=m.map.get(d)||{n:0,j:false},fut=d>t;
        const lv=fut?-1:v.n>=6?4:v.n>=4?3:v.n>=2?2:v.n>=1||v.j?1:0;
        const fill=lv<=0?'var(--hair)':'var(--gold)',op=lv<0?.35:lv===0?.3:[0,.35,.55,.78,1][lv];
        rects+=`<rect x="${LW+c*stepx}" y="${top+r*stepy}" width="${cell}" height="${cell}" rx="${Math.min(4,cell/3)}" fill="${fill}" opacity="${op}" data-d="${d}" data-f="${fut?1:0}"/>`;
      }
    }
    const rl=[0,2,4].map(r=>`<text x="0" y="${top+r*stepy+cell-Math.max(1,(cell-10)/2)}" font-size="10">${WS[r]}</text>`).join('');
    const Hh=top+7*stepy;
    let act=0,wk=0;m.map.forEach((v,d)=>{if(d>=start&&d<=t&&(v.n||v.j))act++});
    const sum=`Aktivita za posledných ${cols} týždňov: ${daysW(act)} s úlohou alebo zápisom v denníku.`;
    return `<div class="ch heat" data-ch="h"><div class="sr">${esc(sum)}</div>
      <svg viewBox="0 0 ${W} ${Hh}" width="${W}" height="${Hh}" role="img" aria-label="${esc(sum)}">${ml}${rl}${rects}</svg></div>
      <div class="legend">menej <i style="opacity:.3"></i><i style="background:var(--gold);opacity:.35"></i><i style="background:var(--gold);opacity:.55"></i><i style="background:var(--gold);opacity:.78"></i><i style="background:var(--gold)"></i> viac</div>`;
  }

  /* ---------- stránka ---------- */
  function delta(m){
    const d=m.cur-m.before,q=`predošlých ${m.len} dní`;
    if(!m.before&&!m.cur)return 'zatiaľ nič, začni jednou';
    return d?`o ${Math.abs(d)} ${d>0?'viac':'menej'} ako za ${q}`:'rovnako ako za '+q;
  }

  /* prepínač obdobia a posúvanie. Obdobie sú kĺzavé dni, nie kalendár: na začiatku týždňa by boli grafy skoro prázdne */
  function head(s,p){
    return `<div class="hd"><div class="seg" role="group" aria-label="Obdobie">
        <button type="button" data-a="mode" data-m="w" aria-pressed="${s.mode==='w'}">7 dní</button>
        <button type="button" data-a="mode" data-m="m" aria-pressed="${s.mode==='m'}">30 dní</button></div>
      <div class="nav"><button type="button" data-a="prev" aria-label="Staršie obdobie">${arrow(LEFT)}</button>
        <div class="lb" aria-live="polite">${esc(label(p))}</div>
        <button type="button" data-a="next" aria-label="Novšie obdobie" ${s.off>=0?'disabled':''}>${arrow(RIGHT)}</button></div></div>`;
  }
  function page(m,W){
    const mode=st.mode,s=m.info,num=(k,v,t)=>`<div class="num"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${t}</div></div>`;
    const moodWord=m.mc?MOODS[Math.max(1,Math.min(5,Math.round(m.avg)))-1]:'—';
    const lanes=[...(m.gar.size?[sleepLane(m)]:[]),
      {t:'Nálada',k:'mood',h:56,v:r=>r.mood||null,none:W<420?'zapíš si ju v denníku':'zapíš si v denníku, ako sa máš'},
      ...(m.gar.size?[trainLane()]:[]),
      {t:'Splnené úlohy',k:'bars',h:44,v:r=>r.n,min:3,lab:v=>v,none:'splň jednu a objaví sa tu'}];
    const won=`<section><h3>Čo sa ti podarilo</h3>${wins(m)}</section>`;
    /* najprv to, čo z údajov vyplýva, až potom čísla a grafy */
    return head(st,m.p)+`
    <div class="cols"><div class="col"><section><h3>Hodnotenie od Claude</h3>${review(m,mode)}</section></div>
      <div class="col">${m.gar.size?`<section><h3>Spánok a zvyšok dňa</h3>${links(m)}</section>`:won}</div></div>
    <div class="nums x4">
      ${num('Splnené úlohy',m.cur,esc(delta(m)))}
      ${num('Séria',s.n+` <small>${pl(s.n,'deň','dni','dní')}</small>`,s.best>0?'rekord '+daysW(s.best):'rekord ťa ešte čaká')}
      ${num('Denník',m.jn+` <small>${m.len===7?'zo':'z'} ${m.len} dní</small>`,m.jn?'dní so zápisom':'zatiaľ bez zápisu')}
      ${num('Nálada',esc(moodWord),m.mc?'priemer z '+m.mc+' '+pl(m.mc,'zápisu','zápisov','zápisov'):'zatiaľ nezapísaná')}
    </div>
    <div class="cols"><div class="col">
      <section><h3>Deň po dni</h3>${dayChart(m,W,st,lanes,r=>facts(m,r))}</section>
      <section><h3>Aktivita</h3>${heat(m,W)}</section>
    </div><div class="col">
      ${m.gar.size?won:''}
    </div></div>`;
  }
  function review(m,mode){
    if(!m.review)return `<div class="muted">${m.anyReview?'Za toto obdobie hodnotenie nie je.':'Prvé hodnotenie príde v nedeľu večer.'}</div>`;
    const {n,key:k}=m.review,t=txt(n.t),b=String(n.b==null?'':n.b);
    return `<div class="read"><div class="cap">${esc(mode==='w'?'Za týždeň '+label(weekOf(add(k,-3))):'Za '+MN[+k.slice(5,7)-1]+' '+k.slice(0,4))}</div>
      ${t?`<div class="rev-t">${esc(t)}</div>`:''}<div class="rev cut">${esc(tight(b))}</div><button type="button" class="link" data-a="note">Čítať celé</button></div>`;
  }
  function wins(m){
    if(!m.wins.length)return '<div class="muted">Keď si do denníka zapíšeš, čo sa ti podarilo, nájdeš to tu. Aj maličkosť sa počíta.</div>';
    return m.wins.map(e=>`<button type="button" class="win" data-a="day" data-d="${esc(e.d)}"><span class="d">${esc(long(e.d))}</span><span class="x">${esc(txt(e.ok))}</span></button>`).join('');
  }

  /* šírka ľavého stĺpca s grafmi; TWO, GAP a SIDE sú tie isté ako v CSS */
  function widths(el){
    const c0=getComputedStyle(el),w=Math.max(280,Math.floor((el.clientWidth||375)-(parseFloat(c0.paddingLeft)||0)-(parseFloat(c0.paddingRight)||0)));
    return w>=TWO?w-GAP-SIDE:w;
  }

  function paint(){
    const el=st.el;if(!el||!el.isConnected)return;
    ensureCss();st.w=el.clientWidth;
    st.m=model(st.mode,st.off,st.S,st.cb&&st.cb.garmin);
    el.innerHTML='<div class="st">'+page(st.m,widths(el))+'</div>';
    bind(el);
  }

  function showTip(ch,html,x,y){
    hideTip(ch);const t=document.createElement('div');t.className='tip';t.innerHTML=html;ch.appendChild(t);
    const w=t.offsetWidth,W=ch.clientWidth;x=Math.max(w/2,Math.min(W-w/2,x));
    t.style.left=x+'px';t.style.top=Math.max(y,t.offsetHeight+2)+'px';
  }
  function hideTip(ch){(ch||st.el).querySelectorAll('.tip').forEach(t=>t.remove())}

  /* spoločné ovládanie grafu: obdobie, výber dňa ťuknutím, myšou aj šípkami. more(tlačidlo,data-a) dostane zvyšok */
  const hover=()=>matchMedia('(hover:hover)').matches;
  function wire(el,s,repaint,factsOf,more){
    const show=b=>{if(b.classList.contains('on'))return;s.sel=b.dataset.d;
      el.querySelectorAll('.hit.on').forEach(x=>x.classList.remove('on'));b.classList.add('on');el.querySelector('.day').innerHTML=dayBox(s.m,s.sel,factsOf)};
    el.onclick=ev=>{
      const b=ev.target.closest('[data-a]'),a=b&&b.dataset.a,hb=ev.target.closest('.hit');
      if(a==='mode'){if(s.mode!==b.dataset.m){s.mode=b.dataset.m;s.off=0;repaint()}}
      else if(a==='prev'){s.off--;repaint()}
      else if(a==='next'){if(s.off<0){s.off++;repaint()}}
      else if(a==='dprev'||a==='dnext'){const h=[...el.querySelectorAll('.hit')],n=h[h.findIndex(x=>x.classList.contains('on'))+(a==='dnext'?1:-1)];
        if(n){show(n);const f=el.querySelector('.day [data-a='+a+']');f&&!f.disabled&&f.focus({preventScroll:true})}}
      else if(hb)show(hb);
      else if(more)more(ev,a,b);
    };
    el.onmouseover=ev=>{const hb=ev.target.closest('.hit');if(hb&&hover())show(hb)};
    el.onfocusin=ev=>{const hb=ev.target.closest('.hit');if(hb)show(hb)};
  }
  function bind(el){
    const showCell=r=>{
      const ch=r.closest('.ch'),d=r.dataset.d,v=st.m.map.get(d)||{n:0,j:false},cr=r.getBoundingClientRect(),pr=ch.getBoundingClientRect();
      const body=r.dataset.f==='1'?'ešte nenastal':(v.n?tasksW(v.n):'bez úlohy')+(v.j?', denník':'');
      showTip(ch,`<b>${esc(long(d))}</b><br><span>${esc(body)}</span>`,cr.left-pr.left+cr.width/2,cr.top-pr.top-4)};
    wire(el,st,paint,r=>facts(st.m,r),(ev,a,b)=>{const cb=st.cb,rc=ev.target.closest('.heat rect');
      if(a==='note')cb.openNote&&st.m.review&&cb.openNote(st.m.review.n);
      else if(a==='day')cb.openDay&&cb.openDay(b.dataset.d);
      else if(rc)showCell(rc);else hideTip()});
    const over=el.onmouseover;
    el.onmouseover=ev=>{over(ev);const rc=ev.target.closest('.heat rect');if(rc&&hover())showCell(rc)};
    el.onmouseout=ev=>{const rc=ev.target.closest('.heat rect');if(rc&&hover())hideTip(rc.closest('.ch'))};
    el.onkeydown=ev=>{if(ev.key==='Escape')hideTip()};
  }

  /* pripojí stránku k prvku a prekreslí ju, keď sa zmení jeho šírka */
  function mount(s,el,S,cb,repaint){
    if(!el)return;
    if(s.ro){s.ro.disconnect();s.ro=null}
    s.el=el;s.S=S||{};s.cb=cb||{};
    repaint();
    if(window.ResizeObserver){
      s.ro=new ResizeObserver(()=>{
        if(!s.el||!s.el.isConnected){s.ro&&s.ro.disconnect();return}
        const w=s.el.clientWidth;if(w&&Math.abs(w-s.w)>=2)repaint();
      });
      s.ro.observe(el);
    }
  }
  root.Stats={render:(el,S,cb)=>mount(st,el,S,cb,paint),
    u:{esc,txt,tight,objs,pl,nf,hm,hc,cap,dm,dow,add,long,sport,RE,today,span,garminDays,habit,until,widths,ensureCss,sleepLane,fSleep,fTrain,dayChart,trainLane,head,wire,mount}};
})(typeof self!=='undefined'?self:globalThis);
