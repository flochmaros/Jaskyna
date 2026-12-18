/* Prehľad: týždeň/mesiac, grafy bez knižníc (HTML + SVG), farby iba cez CSS premenné.
   Stats.render(el,S,{openNote(note),openDay(ymd)}) */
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
  const clampMood=m=>{m=Math.round(+m);return m>=1&&m<=5?m:0};

  /* stav prežije prekreslenie */
  const st={mode:'w',off:0,el:null,S:null,cb:null,ro:null,w:0};

  function today(){return window.Seria?Seria.ymd(Date.now()):fromU(Date.now())}

  function period(mode,off,t){
    let start,n;
    if(mode==='w'){start=add(t,-dow(t)+7*off);n=7}
    else{const a=t.split('-'),u=new Date(Date.UTC(+a[0],a[1]-1+off,1));
      start=fromU(u.getTime());n=new Date(Date.UTC(u.getUTCFullYear(),u.getUTCMonth()+1,0)).getUTCDate()}
    const days=[];for(let i=0;i<n;i++)days.push(add(start,i));
    return {start,end:days[n-1],days}
  }
  function prevPeriod(mode,p){
    if(mode==='w')return period('w',0,add(p.start,-7));
    const a=p.start.split('-');return period('m',0,fromU(Date.UTC(+a[0],a[1]-2,1)))
  }
  function label(mode,p){
    const a=p.start.split('-'),b=p.end.split('-');
    if(mode==='m')return MN[a[1]-1]+' '+a[0];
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
  function sum(map,days,t,upto){let s=0;for(let i=0;i<days.length&&i<upto;i++){const v=map.get(days[i]);if(v&&days[i]<=t)s+=v.n}return s}

  function model(mode,off,S){
    S={tasks:objs(S&&S.tasks),journal:objs(S&&S.journal),notes:objs(S&&S.notes)};
    const t=today(),map=safeDays(S),p=period(mode,off,t),pp=prevPeriod(mode,p);
    const elapsed=p.days.filter(d=>d<=t).length;
    const cur=sum(map,p.days,t,elapsed);
    const before=sum(map,pp.days,'9999-99-99',Math.min(elapsed,pp.days.length));
    let jn=0,msum=0,mc=0;
    const rows=p.days.map(d=>{const v=map.get(d)||{n:0,j:false,mood:0},fut=d>t;
      if(!fut){if(v.j)jn++;if(v.mood){msum+=v.mood;mc++}}
      return {d,n:fut?0:v.n,j:v.j&&!fut,mood:fut?0:v.mood,fut,today:d===t}});
    let info={n:0,best:0};try{info=Seria.info(S)}catch(e){}
    // poznámky od Claude
    const notes=Array.isArray(S&&S.notes)?S.notes:[];
    let review=null,anyReview=false,old=null;
    notes.forEach(n=>{if(!n||typeof n.id!=='string')return;
      const w=/^r-(\d{4}-\d{2}-\d{2})$/.exec(n.id),m=/^rm-(\d{4}-\d{2})$/.exec(n.id);
      if(w||m)anyReview=true;
      let key=null;
      if(mode==='w'&&w&&w[1]>=p.start&&w[1]<=p.end)key=w[1];
      if(mode==='m'&&m&&m[1]===p.start.slice(0,7))key=m[1];
      if(key&&(!review||key>review.key))review={key,n};
      if(mode==='w'&&w&&w[1]<p.start&&(!old||w[1]>old.key))old={key:w[1],n};
      if(mode==='m'&&m&&m[1]<p.start.slice(0,7)&&(!old||m[1]>old.key))old={key:m[1],n}});
    // čo sa podarilo
    const wins=(Array.isArray(S&&S.journal)?S.journal:[]).filter(e=>e&&typeof e.d==='string'&&RE.test(e.d)&&e.d>=p.start&&e.d<=p.end&&e.d<=t&&txt(e.ok))
      .sort((a,b)=>a.d<b.d?1:a.d>b.d?-1:0).slice(0,7);
    return {t,map,p,pp,elapsed,cur,before,rows,jn,avg:mc?msum/mc:0,mc,info,review:review&&review.n,old:off===0&&!review?old:null,anyReview,wins,
      hasData:rows.some(r=>r.n||r.j||r.mood)};
  }

  /* ---------- CSS ---------- */
  const CSS=`
.st{container-type:inline-size;container-name:st;color:var(--ivory);padding:4px 0 24px}
.st *{box-sizing:border-box}
.st button{background:none;border:0;padding:0;margin:0;font:inherit;color:inherit;cursor:pointer;-webkit-appearance:none;appearance:none}
.st .hd{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:6px 0 16px}
.st .seg{display:inline-flex;border:1px solid var(--hair);border-radius:99px;padding:2px}
.st .seg button{padding:7px 16px;border-radius:99px;font-size:14px;color:var(--ash);min-height:34px}
.st .seg button[aria-pressed=true]{background:var(--gold);color:var(--onacc)}
.st .nav{display:flex;align-items:center;gap:2px}
.st .nav .lb{min-width:128px;text-align:center;font-size:15px;color:var(--ivory)}
.st .nav button{width:40px;height:40px;border-radius:99px;color:var(--ivory);display:grid;place-items:center}
.st .nav button:disabled{opacity:.25;cursor:default}
.st .nav svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.st .nums{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px}
.st .num{border:1px solid var(--hair);background:var(--dial);border-radius:14px;padding:12px 14px;min-width:0}
.st .num .k{font-size:13px;color:var(--ash);line-height:18px;height:18px}
.st .num .v{font-size:28px;font-weight:300;line-height:38px;height:38px;white-space:nowrap;color:var(--ivory)}
.st .num .v small{font-size:14px;color:var(--ash);font-weight:400}
.st .num .s{font-size:13px;color:var(--ash);margin-top:2px;line-height:1.3}
.st .grid{display:grid;grid-template-columns:1fr;gap:14px}
.st .card{border:1px solid var(--hair);background:var(--dial);border-radius:14px;padding:14px;min-width:0}
.st .card h3{font-size:13px;font-weight:400;color:var(--ash);margin-bottom:10px}
.st .full{grid-column:1/-1}
.st .ch{position:relative;width:100%;touch-action:manipulation}
.st .ch svg{display:block;width:100%;height:auto;overflow:visible}
.st .ch .hit{position:absolute;top:0;background:none;border-radius:6px;padding:0}
.st .ch .hit:focus-visible,.st .ch .hit.on{background:var(--track)}
.st .ch .hit.fut{cursor:default}
@media(hover:hover){.st .ch .hit:not(.fut):hover{background:var(--track)}}
.st .tip{position:absolute;z-index:3;pointer-events:none;background:var(--raise);color:var(--ivory);border:1px solid var(--hair);border-radius:8px;padding:6px 9px;font-size:13px;line-height:1.3;white-space:nowrap;transform:translate(-50%,-100%);box-shadow:0 4px 14px rgba(0,0,0,.18)}
.st .tip b{font-weight:500}
.st .tip span{color:var(--ash)}
.st .empty{position:absolute;left:0;right:0;top:34%;text-align:center;color:var(--ash);font-size:14px;padding:0 20px;pointer-events:none;line-height:1.4}
.st .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.st text{font-family:inherit;fill:var(--ash)}
.st text.hot{fill:var(--ivory)}
.st .heat rect{cursor:pointer}
.st .legend{display:flex;align-items:center;gap:6px;justify-content:flex-end;font-size:12px;color:var(--ash);margin-top:8px}
.st .legend i{width:12px;height:12px;border-radius:3px;background:var(--hair);display:inline-block}
.st .rev{white-space:pre-wrap;word-wrap:break-word;overflow-wrap:anywhere;font-size:15px;line-height:1.5;color:var(--ivory)}
.st .rev-t{font-weight:500;margin-bottom:6px;font-size:15px}
.st .muted{color:var(--ash);font-size:15px;line-height:1.45}
.st .link{margin-top:10px;color:var(--ash);font-size:13px;text-decoration:underline;text-underline-offset:3px;padding:6px 0}
.st .win{display:flex;gap:12px;align-items:baseline;width:100%;text-align:left;padding:10px 0;border-top:1px solid var(--hair);color:var(--ivory)}
.st .win:first-of-type{border-top:0}
.st .win .d{flex:none;width:92px;font-size:13px;color:var(--ash)}
.st .win .x{flex:1;min-width:0;font-size:15px;line-height:1.4;overflow-wrap:anywhere}
@container st (min-width:640px){
  .st .nums{grid-template-columns:repeat(4,1fr)}
}
@container st (min-width:1100px){
  .st .grid{grid-template-columns:1fr 1fr;gap:16px}
  .st .card{padding:18px}
}
@media(prefers-reduced-motion:no-preference){.st .tip{animation:stin .12s ease-out}@keyframes stin{from{opacity:0}to{opacity:1}}}
`;
  function ensureCss(){if(document.getElementById('st-css'))return;const s=document.createElement('style');s.id='st-css';s.textContent=CSS;document.head.appendChild(s)}

  /* ---------- grafy ---------- */
  const PADL=44,H=150,PT=22,PB=24;
  function xlabels(rows,slot,mode,plotW){
    // týždeň: Po..Ne; mesiac: každý n-tý podľa šírky
    const step=mode==='w'?1:slot*5>=36?5:slot*10>=36?10:15;
    let s='';
    rows.forEach((r,i)=>{
      const dn=+r.d.slice(8);
      if(mode==='w'){s+=`<text x="${PADL+slot*i+slot/2}" y="${H-6}" text-anchor="middle" font-size="12" class="${r.today?'hot':''}">${WS[dow(r.d)]}</text>`}
      else if(dn===1||dn%step===0){s+=`<text x="${PADL+slot*i+slot/2}" y="${H-6}" text-anchor="middle" font-size="11" class="${r.today?'hot':''}">${dn}</text>`}
    });
    return s;
  }
  function barPath(x,y,w,h,r){r=Math.min(r,w/2,h);return `M${x} ${y+h}V${y+r}Q${x} ${y} ${x+r} ${y}H${x+w-r}Q${x+w} ${y} ${x+w} ${y+r}V${y+h}Z`}

  function barChart(m,W,mode){
    const n=m.rows.length,plotW=W-PADL-2,slot=plotW/n,bw=Math.max(3,Math.min(mode==='w'?28:18,slot*.6));
    const base=H-PB,top=PT,ymax=Math.max(3,...m.rows.map(r=>r.n));
    const maxN=Math.max(...m.rows.map(r=>r.n));let maxI=m.rows.findIndex(r=>r.n===maxN);
    let g='',lab='',hits='';
    m.rows.forEach((r,i)=>{
      const cx=PADL+slot*i+slot/2,x=cx-bw/2;
      if(r.fut){g+=`<rect x="${x}" y="${base-2}" width="${bw}" height="2" rx="1" fill="var(--gold)" opacity=".18"/>`}
      else if(r.n>0){const h=Math.max(3,(base-top)*r.n/ymax);g+=`<path d="${barPath(x,base-h,bw,h,4)}" fill="var(--gold)"/>`;
        if(mode==='w'||i===maxI)lab+=`<text x="${cx}" y="${base-h-5}" text-anchor="middle" font-size="12" class="hot">${r.n}</text>`}
      else g+=`<rect x="${x}" y="${base-2}" width="${bw}" height="2" rx="1" fill="var(--gold)" opacity=".28"/>`;
      hits+=`<button type="button" class="hit${r.fut?' fut':''}" style="left:${PADL+slot*i}px;width:${slot}px;height:${H-PB+PB}px" data-i="${i}" data-k="b" aria-label="${esc(long(r.d))}: ${r.fut?'ešte nenastal':tasksW(r.n)}"></button>`;
    });
    const total=m.cur,best=maxN>0?long(m.rows[maxI].d):'';
    const sum=`Splnené úlohy za deň: spolu ${tasksW(total)}${maxN>0?', najviac '+tasksW(maxN)+' ('+best+')':''}.`;
    return `<div class="ch" data-ch="b" style="height:${H}px"><div class="sr">${esc(sum)}</div>
      <svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(sum)}"><line x1="${PADL}" x2="${W}" y1="${base+.5}" y2="${base+.5}" stroke="var(--hair)" stroke-width="1"/>${g}${lab}${xlabels(m.rows,slot,mode,plotW)}</svg>${hits}
      ${m.hasData?'':`<div class="empty">Zatiaľ tu nič nie je. Splň jednu úlohu a objaví sa prvý stĺpec.</div>`}</div>`;
  }

  function moodChart(m,W,mode){
    const n=m.rows.length,plotW=W-PADL-2,slot=plotW/n;
    const top=PT,base=H-PB,yOf=v=>base-8-(base-8-top)*(v-1)/4;
    let g='',hits='',pts=[];
    // jemné vodidlá len pri krajných hodnotách
    g+=`<line x1="${PADL}" x2="${W}" y1="${yOf(5)}" y2="${yOf(5)}" stroke="var(--hair)" stroke-width="1" stroke-dasharray="2 4" opacity=".7"/>`;
    g+=`<line x1="${PADL}" x2="${W}" y1="${base+.5}" y2="${base+.5}" stroke="var(--hair)" stroke-width="1"/>`;
    g+=`<text x="${PADL-8}" y="${yOf(5)+4}" text-anchor="end" font-size="12">skvelý</text><text x="${PADL-8}" y="${yOf(1)+4}" text-anchor="end" font-size="12">zlý</text>`;
    let seg='';let prev=null;
    m.rows.forEach((r,i)=>{
      const cx=PADL+slot*i+slot/2;
      if(r.mood){const y=yOf(r.mood);
        if(prev&&prev.i===i-1)seg+=`<line x1="${prev.x}" y1="${prev.y}" x2="${cx}" y2="${y}" stroke="var(--gold)" stroke-width="1" opacity=".35"/>`;
        pts.push(`<circle cx="${cx}" cy="${y}" r="${mode==='w'?5:Math.max(2.5,Math.min(4,slot/3))}" fill="var(--gold)"/>`);prev={i,x:cx,y}}
      hits+=`<button type="button" class="hit${r.fut?' fut':''}" style="left:${PADL+slot*i}px;width:${slot}px;height:${H}px" data-i="${i}" data-k="m" aria-label="${esc(long(r.d))}: ${r.fut?'ešte nenastal':r.mood?'nálada '+MOODS[r.mood-1]:'bez nálady'}"></button>`;
    });
    const filled=m.rows.filter(r=>r.mood);
    const sum=filled.length?`Nálada: zapísaná v ${daysW(filled.length)}, v priemere ${MOODS[Math.round(m.avg)-1]}.`:'Nálada: zatiaľ nič zapísané.';
    return `<div class="ch" data-ch="m" style="height:${H}px"><div class="sr">${esc(sum)}</div>
      <svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(sum)}">${g}${seg}${pts.join('')}${xlabels(m.rows,slot,mode,plotW)}</svg>${hits}
      ${filled.length?'':`<div class="empty">Zapíš si v denníku, ako sa máš, a tu sa objaví tvoja nálada.</div>`}</div>`;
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
  function delta(m,mode){
    const w=mode==='w'?'minulého týždňa':'minulého mesiaca';
    const d=m.cur-m.before;
    if(m.before===0&&m.cur===0)return 'zatiaľ nič, začni jednou';
    const q=mode==='w'?'minulý týždeň':'minulý mesiac';
    if(d>0)return 'o '+d+' viac ako '+q+' v tomto čase';
    if(d<0)return 'o '+(-d)+' menej ako '+q+' v tomto čase';
    return 'rovnako ako '+q+' v tomto čase';
  }
  function page(m,W){
    const mode=st.mode,s=m.info;
    const arrow=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
    const moodWord=m.mc?MOODS[Math.max(1,Math.min(5,Math.round(m.avg)))-1]:'—';
    const seriesSub=s.best>0?'rekord '+daysW(s.best):'rekord ťa ešte čaká';
    let h=`<div class="hd"><div class="seg" role="group" aria-label="Obdobie">
        <button type="button" data-a="mode" data-m="w" aria-pressed="${mode==='w'}">Týždeň</button>
        <button type="button" data-a="mode" data-m="m" aria-pressed="${mode==='m'}">Mesiac</button></div>
      <div class="nav"><button type="button" data-a="prev" aria-label="Staršie obdobie">${arrow('M15 5l-7 7 7 7')}</button>
        <div class="lb" aria-live="polite">${esc(label(mode,m.p))}</div>
        <button type="button" data-a="next" aria-label="Novšie obdobie" ${st.off>=0?'disabled':''}>${arrow('M9 5l7 7-7 7')}</button></div></div>
    <div class="nums">
      <div class="num"><div class="k">Splnené úlohy</div><div class="v">${m.cur}</div><div class="s">${esc(delta(m,mode))}</div></div>
      <div class="num"><div class="k">Séria</div><div class="v">${s.n} <small>${pl(s.n,'deň','dni','dní')}</small></div><div class="s">${esc(seriesSub)}</div></div>
      <div class="num"><div class="k">Denník</div><div class="v">${m.jn} <small>zo ${daysW(m.elapsed)}</small></div><div class="s">${m.elapsed?(m.jn?'dní so zápisom':'zatiaľ bez zápisu'):'obdobie ešte nezačalo'}</div></div>
      <div class="num"><div class="k">Nálada</div><div class="v">${esc(moodWord)}</div><div class="s">${m.mc?'priemer z '+m.mc+' '+pl(m.mc,'zápisu','zápisov','zápisov'):'zatiaľ nezapísaná'}</div></div>
    </div>
    <div class="grid">
      <div class="card"><h3>Splnené úlohy za deň</h3>${barChart(m,W.chart,mode)}</div>
      <div class="card"><h3>Nálada</h3>${moodChart(m,W.chart,mode)}</div>
      <div class="card full"><h3>Aktivita</h3>${heat(m,W.heat)}</div>
      <div class="card"><h3>Hodnotenie od Claude</h3>${review(m,mode)}</div>
      <div class="card"><h3>Čo sa ti podarilo</h3>${wins(m)}</div>
    </div>`;
    return h;
  }
  function review(m,mode){
    if(m.review){const n=m.review,t=String(n.t==null?'':n.t).trim(),b=String(n.b==null?'':n.b);
      return `${t?`<div class="rev-t">${esc(t)}</div>`:''}<div class="rev">${esc(b)}</div><button type="button" class="link" data-a="note">Otvoriť poznámku</button>`}
    if(m.old){const n=m.old.n,t=String(n.t==null?'':n.t).trim(),b=String(n.b==null?'':n.b),k=m.old.key;
      const cap=mode==='w'?'Za týždeň '+label('w',period('w',0,add(k,-3))):'Za '+MN[+k.slice(5,7)-1]+' '+k.slice(0,4);
      return `<div class="muted" style="font-size:13px;margin-bottom:6px">${esc(cap)}</div>${t?`<div class="rev-t">${esc(t)}</div>`:''}<div class="rev">${esc(b)}</div><button type="button" class="link" data-a="oldnote">Otvoriť poznámku</button>`}
    return `<div class="muted">${m.anyReview?'Za toto obdobie hodnotenie nie je.':'Prvé hodnotenie príde v nedeľu večer.'}</div>`;
  }
  function wins(m){
    if(!m.wins.length)return `<div class="muted">${m.p.start>m.t?'Toto obdobie ešte nezačalo.':'Keď si do denníka zapíšeš, čo sa ti podarilo, nájdeš to tu. Aj maličkosť sa počíta.'}</div>`;
    return m.wins.map(e=>`<button type="button" class="win" data-a="day" data-d="${esc(e.d)}"><span class="d">${esc(long(e.d))}</span><span class="x">${esc(txt(e.ok))}</span></button>`).join('');
  }

  function widths(el){
    const w=Math.max(280,Math.floor(el.clientWidth||375));
    // karty majú padding 14/18 + border; pri 1100+ sú grafy vedľa seba
    const pad=w>=1100?38:30,chart=w>=1100?Math.floor((w-16)/2)-pad:w-pad;
    return {chart:Math.max(240,chart),heat:Math.max(240,w-pad)};
  }
  function scrollParent(el){let p=el.parentElement;while(p){const o=getComputedStyle(p).overflowY;if((o==='auto'||o==='scroll')&&p.scrollHeight>p.clientHeight)return p;p=p.parentElement}return null}

  function paint(){
    const el=st.el;if(!el||!el.isConnected)return;
    ensureCss();
    const sp=scrollParent(el),sy=sp?sp.scrollTop:0;
    const W=widths(el);st.w=el.clientWidth;
    st.m=model(st.mode,st.off,st.S);
    el.innerHTML='<div class="st">'+page(st.m,W)+'</div>';
    if(sp)sp.scrollTop=sy;
    bind(el);
  }

  function tipFor(k,i,m){
    if(k==='h')return null;
    const r=m.rows[i];if(!r||r.fut)return null;
    if(k==='b')return `<b>${esc(long(r.d))}</b><br><span>${tasksW(r.n)}</span>`;
    return `<b>${esc(long(r.d))}</b><br><span>${r.mood?MOODS[r.mood-1]:'bez nálady'}</span>`;
  }
  function showTip(ch,html,x,y){
    hideTip(ch);const t=document.createElement('div');t.className='tip';t.innerHTML=html;ch.appendChild(t);
    const w=t.offsetWidth,W=ch.clientWidth;x=Math.max(w/2,Math.min(W-w/2,x));
    t.style.left=x+'px';t.style.top=Math.max(y,t.offsetHeight+2)+'px';
  }
  function hideTip(ch){(ch||st.el).querySelectorAll('.tip').forEach(t=>t.remove());(ch||st.el).querySelectorAll('.hit.on').forEach(b=>b.classList.remove('on'))}

  function bind(el){
    const m=()=>st.m;
    const showHit=b=>{
      const ch=b.parentNode,i=+b.dataset.i,html=tipFor(b.dataset.k,i,m());
      if(!html){hideTip(ch);return}
      const x=b.offsetLeft+b.offsetWidth/2;
      let y=PT;if(b.dataset.k==='b'){const r=m().rows[i],ymax=Math.max(3,...m().rows.map(q=>q.n));y=(H-PB)-(H-PB-PT)*r.n/ymax-26}
      else{const r=m().rows[i];if(r.mood)y=(H-PB-8)-(H-PB-8-PT)*(r.mood-1)/4-12}
      showTip(ch,html,x,y);b.classList.add('on');
    };
    const showCell=(r,ch)=>{
      const d=r.dataset.d,v=m().map.get(d)||{n:0,j:false};
      const cr=r.getBoundingClientRect(),pr=ch.getBoundingClientRect();
      const body=r.dataset.f==='1'?'ešte nenastal':(v.n?tasksW(v.n):'bez úlohy')+(v.j?', denník':'');
      showTip(ch,`<b>${esc(long(d))}</b><br><span>${esc(body)}</span>`,cr.left-pr.left+cr.width/2,cr.top-pr.top-4);
    };
    el.onclick=ev=>{
      const t=ev.target,b=t.closest&&t.closest('[data-a]');
      if(b&&el.contains(b)){
        const a=b.dataset.a;
        if(a==='mode'){if(st.mode!==b.dataset.m){st.mode=b.dataset.m;st.off=0;paint()}return}
        if(a==='prev'){st.off--;paint();return}
        if(a==='next'){if(st.off<0){st.off++;paint()}return}
        if(a==='note'){st.cb&&st.cb.openNote&&m().review&&st.cb.openNote(m().review);return}
        if(a==='oldnote'){st.cb&&st.cb.openNote&&m().old&&st.cb.openNote(m().old.n);return}
        if(a==='day'){st.cb&&st.cb.openDay&&st.cb.openDay(b.dataset.d);return}
      }
      const hb=t.closest&&t.closest('.hit');
      if(hb){hb.classList.contains('on')?hideTip(hb.parentNode):showHit(hb);return}
      const rc=t.closest&&t.closest('.heat rect');
      if(rc){showCell(rc,rc.closest('.ch'));return}
      hideTip();
    };
    el.onmouseover=ev=>{const t=ev.target,hb=t.closest&&t.closest('.hit');
      if(hb&&matchMedia('(hover:hover)').matches)showHit(hb);
      const rc=t.closest&&t.closest('.heat rect');if(rc&&matchMedia('(hover:hover)').matches)showCell(rc,rc.closest('.ch'))};
    el.onmouseout=ev=>{const t=ev.target;if(t.closest&&(t.closest('.hit')||t.closest('.heat rect'))&&matchMedia('(hover:hover)').matches)hideTip(t.closest('.ch'))};
    el.onfocusin=ev=>{const hb=ev.target.closest&&ev.target.closest('.hit');if(hb)showHit(hb)};
    el.onfocusout=ev=>{const hb=ev.target.closest&&ev.target.closest('.hit');if(hb)hideTip(hb.parentNode)};
    el.onkeydown=ev=>{if(ev.key==='Escape')hideTip()};
  }

  function render(el,S,cb){
    if(!el)return;
    if(st.ro){st.ro.disconnect();st.ro=null}
    st.el=el;st.S=S||{};st.cb=cb||{};
    paint();
    if(window.ResizeObserver){
      st.ro=new ResizeObserver(()=>{
        if(!st.el||!st.el.isConnected){st.ro&&st.ro.disconnect();return}
        const w=st.el.clientWidth;if(w&&Math.abs(w-st.w)>=2)paint();
      });
      st.ro.observe(el);
    }
  }
  root.Stats={render};
})(typeof self!=='undefined'?self:globalThis);
