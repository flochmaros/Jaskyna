/* Hlasový denník. Záznamy (blob) žijú v IndexedDB, v zápise je len popis: a:[{id,ts,dur,mime,size[,r][,p]}], p = až 48 výšok vlnky (0-9a-z).
   Dve zariadenia spoja záznamy toho istého dňa zjednotením podľa id; zmazaný záznam nechá stopu S.deleted['audio:'+id]
   (r = čas vrátenia späť; stopa platí len vtedy, keď je novšia než r). Server dostáva každý záznam raz (akcie aput/aget/adel).
   API: Zvuk.init({...}), Zvuk.fill(el), Zvuk.sync(), Zvuk.clean(a), Zvuk.merge(a,b,del), Zvuk.drop(z), Zvuk.undrop(z). */
window.Zvuk=(()=>{
  const MAX=300000,UPMAX=4e6,MIME=/^audio\/(mp4|webm|ogg|aac|mpeg)$/,ID=/^[\w-]{1,40}$/;
  let H=null,db=null,rec=null,cur=null,flushing=false,offUntil=0,fresh=null;
  const pend=new Map(),au=new Audio();au.preload='none';
  const $$=s=>document.querySelectorAll(s);
  const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const mmss=s=>{s=Math.max(0,Math.round(s||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
  const hm=t=>{const x=new Date(t);return String(x.getHours()).padStart(2,'0')+':'+String(x.getMinutes()).padStart(2,'0')};
  const msg=t=>H&&H.snack(t);
  const SP=()=>navigator.audioSession;
  /* iPhone: pre nahrávanie treba 'play-and-record', potom sa vráti to, čo bolo (fx.js používa 'ambient' alebo 'playback') */
  function session(t){let prev=null;try{const s=SP();if(s){prev=s.type;s.type=t}}catch(e){}
    return ()=>{try{const s=SP();if(s&&prev!=null)s.type=prev}catch(e){}}}

  /* ---------- zápis: čistenie a spájanie popisov ---------- */
  function clean(a){if(!Array.isArray(a))return [];const seen=new Set(),o=[];
    a.forEach(x=>{if(!x||typeof x!=='object'||typeof x.id!=='string'||!ID.test(x.id)||seen.has(x.id)||!MIME.test(x.mime))return;
      if(!Number.isFinite(x.ts)||!Number.isFinite(x.dur)||!Number.isFinite(x.size)||o.length>=60)return;seen.add(x.id);
      const m={id:x.id,ts:x.ts,dur:Math.min(Math.max(x.dur,0),MAX/1000+5),mime:x.mime,size:Math.max(0,x.size)};
      if(Number.isFinite(x.r)&&x.r>0)m.r=x.r;if(typeof x.p==='string'&&/^[0-9a-z]{1,48}$/.test(x.p))m.p=x.p;o.push(m)});
    return o.sort((p,q)=>p.ts-q.ts||(p.id<q.id?-1:1))}
  function merge(a,b,del){const m=new Map();del=del||{};
    [...(a||[]),...(b||[])].forEach(x=>{const o=m.get(x.id);if(!o||(x.r||0)>(o.r||0))m.set(x.id,x)});
    return clean([...m.values()].filter(x=>!(del['audio:'+x.id]>=(x.r||0))))}

  /* ---------- IndexedDB ---------- */
  function open(){if(db)return db;
    return db=new Promise((ok,no)=>{if(!window.indexedDB)return no(new Error('idb'));
      const r=indexedDB.open('jaskyna-zvuk'+(H&&H.key?'-'+H.key:''),1);
      r.onupgradeneeded=()=>{r.result.createObjectStore('b',{keyPath:'id'});r.result.createObjectStore('q',{keyPath:'id'})};
      r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error||new Error('idb'))}).catch(e=>{db=null;throw e})}
  async function tx(st,mode,f){const d=await open();
    return new Promise((ok,no)=>{const t=d.transaction(st,mode);let res;
      const q=f(...[].concat(st).map(s=>t.objectStore(s)));if(q)q.onsuccess=()=>{res=q.result};
      t.oncomplete=()=>ok(res);t.onerror=t.onabort=()=>no(t.error||new Error('idb'))})}
  const getB=id=>tx('b','readonly',s=>s.get(id));
  const keysB=()=>tx('b','readonly',s=>s.getAllKeys());
  const allQ=()=>tx('q','readonly',s=>s.getAll());

  /* ---------- nahrávanie ---------- */
  const DIAG='jaskyna-zvuk-diag',DEAD='Mikrofón neposiela zvuk. Zavri a znova otvor Jaskyňu.',STEP=9,TICK=70;
  const still=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  let wl=null,raf=0;
  /* displej sa počas nahrávania nesmie zamknúť (po 30 s by iPhone appku uspal) */
  function getWL(){try{if(!navigator.wakeLock||document.visibilityState!=='visible'||(wl&&!wl.released))return;
    navigator.wakeLock.request('screen').then(l=>{if(!rec){l.release().catch(()=>{});return}wl=l},()=>{}).catch(()=>{})}catch(e){}}
  function relWL(){try{wl&&wl.release().catch(()=>{})}catch(e){}wl=null}
  function tear(r){const mr=r.mr;if(mr){mr.ondataavailable=mr.onstop=mr.onerror=null;try{mr.state!=='inactive'&&mr.stop()}catch(e){}}
    try{r.stream&&r.stream.getTracks().forEach(t=>t.stop())}catch(e){}try{r.ac&&r.ac.close()}catch(e){}r.an=null;r.ac=null}
  /* mikrofón, analyzér a rekordér; plain = čistý pokus bez volieb (druhý pokus po tichu) */
  async function attach(r,plain){
    const stream=await navigator.mediaDevices.getUserMedia(plain?{audio:true}:{audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
    const gone=()=>r.ending||r.done;
    if(gone()){stream.getTracks().forEach(t=>t.stop());return}
    r.stream=stream;r.maxabs=0;r.n=0;r.pk=[];
    try{const AC=window.AudioContext||window.webkitAudioContext,c=new AC(),an=c.createAnalyser();an.fftSize=1024;
      c.createMediaStreamSource(stream).connect(an);r.ac=c;r.an=an;r.fb=new Float32Array(an.fftSize);
      await Promise.race([c.resume(),new Promise(k=>setTimeout(k,700))])}catch(e){}
    if(gone()){tear(r);return}
    const mt=['audio/mp4','audio/webm;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(t));
    const o={};if(mt)o.mimeType=mt;if(!plain)o.audioBitsPerSecond=32000;
    const mr=new MediaRecorder(stream,o);r.mr=mr;r.chunks=[];r.bytes=0;r.mime=(mr.mimeType||mt||'audio/webm').split(';')[0];
    mr.ondataavailable=e=>{if(r.mr===mr&&e.data&&e.data.size){r.chunks.push(e.data);r.bytes+=e.data.size}};
    mr.onstop=()=>{if(r.mr===mr)setTimeout(()=>finish(r),150)};
    mr.onerror=()=>{if(r.mr===mr)end(true,'chyba rekordéra')};
    stream.getTracks().forEach(t=>t.addEventListener('ended',()=>{if(r.stream===stream)end(true,'mikrofón sa vypol')}));
    plain?mr.start():mr.start(1000);r.t0=performance.now();
    r.wd=setTimeout(()=>watch(r),2500)}
  /* po 2,5 s musia byť v rekordéri bajty a stopa nesmie byť stíšená; inak jeden čistý reštart, potom jasná správa */
  async function watch(r){
    const live=()=>rec===r&&!r.ending&&!r.done;if(!live())return;
    const tr=r.stream&&r.stream.getAudioTracks()[0];
    try{r.mr.state==='recording'&&r.mr.requestData()}catch(e){}
    await new Promise(k=>setTimeout(k,500));if(!live())return;
    const zero=!!(r.an&&r.ac&&r.ac.state==='running'&&r.n>20&&r.maxabs===0); // presné ticho; tiché ticho miestnosti to nie je
    if(!(!r.bytes||(tr&&tr.muted)||(zero&&!r.restarted)))return;
    if(r.restarted)return die(r);
    r.restarted=true;tear(r);r.mr=null;r.stream=null;
    try{await attach(r,true)}catch(e){if(live())die(r)}}
  function die(r){r.keep=false;r.msg=DEAD;end(false,'mikrofón mlčí')}
  async function start(){
    if(rec)return;
    if(!window.MediaRecorder||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)return msg('Tento prehliadač nevie nahrávať zvuk.');
    stopPlay();
    if(window.FX)FX.hold=true; // zvukový kontext appky sa zahodí skôr, než sa otvorí mikrofón
    const back=session('play-and-record');
    const r=rec={mr:null,stream:null,chunks:[],bytes:0,d:H.today(),t0:0,back,mime:'audio/mp4',keep:true,lvl:0,hist:[],pk:[],lt:performance.now(),restarted:false};
    getWL();r.tm=setInterval(tick,TICK);paintAll();
    try{await attach(r,false)}
    catch(e){if(rec!==r)return;r.done=true;clearInterval(r.tm);tear(r);back();relWL();if(window.FX)FX.hold=false;rec=null;paintAll();const n=e&&e.name;
      return msg(n==='NotAllowedError'||n==='SecurityError'?'Mikrofón nie je povolený. Povoľ ho v nastaveniach prehliadača a skús znova.':n==='NotFoundError'?'Nenašiel som mikrofón.':'Mikrofón sa nepodarilo zapnúť.')}}
  const elapsed=()=>rec&&rec.t0?performance.now()-rec.t0:0;
  function tick(){const r=rec;if(!r)return;const ms=elapsed();let v=0;
    if(r.an&&!r.ending){try{r.an.getFloatTimeDomainData(r.fb);let s=0,mx=0;for(const x of r.fb){s+=x*x;const a=Math.abs(x);if(a>mx)mx=a}
      if(mx>r.maxabs)r.maxabs=mx;r.n++;v=Math.pow(Math.max(0,(Math.sqrt(s/r.fb.length)-.006)/.12),.6);if(v>1)v=1}catch(e){}}
    r.lvl+=(v-r.lvl)*(v>r.lvl?.7:.22);r.hist.push(r.lvl);if(r.hist.length>600)r.hist.splice(0,200);r.pk.push(r.lvl);r.lt=performance.now();
    $$('.zv .zt').forEach(e=>e.textContent=mmss(ms/1000)+(ms>=MAX-30000?' / 5:00':''));
    if(ms>=MAX)end(true,'limit 5:00')}
  function end(keep,why){if(!rec)return;const r=rec;if(!keep)r.keep=false;
    if(r.ending)return;r.ending=true;r.why=r.why||why||(keep?'uložiť':'zahodiť');r.dur=elapsed()/1000;clearTimeout(r.wd);
    if(keep&&!still())$$('.zrc').forEach(e=>e.classList.add('zsv'));
    const mr=r.mr;if(!mr||mr.state==='inactive'){finish(r);return}
    try{keep&&mr.requestData()}catch(e){}
    r.fb2=setTimeout(()=>finish(r),2000);
    try{mr.stop()}catch(e){finish(r)}}
  function peaks(pk){const n=Math.min(48,pk.length);if(n<4)return '';const b=[];let mx=0;
    for(let i=0;i<n;i++){let m=0;for(let j=Math.floor(i*pk.length/n);j<Math.floor((i+1)*pk.length/n);j++)if(pk[j]>m)m=pk[j];b.push(m);if(m>mx)mx=m}
    return mx<.02?'':b.map(v=>Math.max(1,Math.round(v/mx*35)).toString(36)).join('')}
  function diagSave(r,mut){try{const s=SP();localStorage.setItem(DIAG,JSON.stringify({t:Date.now(),why:r.why||'',dur:Math.round((r.dur||0)*10)/10,bytes:r.bytes||0,chunks:r.chunks.length,mime:r.mime||'',mut:!!mut,ses:s?s.type:'-',hid:document.visibilityState==='hidden',re:!!r.restarted}))}catch(e){}}
  function diag(){try{const x=JSON.parse(localStorage.getItem(DIAG));if(!x)throw 0;
    return 'Posledný záznam: '+[esc(x.why),x.dur+' s',x.bytes+' B',x.chunks+' častí',esc(x.mime),'mikrofón '+(x.mut?'stíšený':'ok'),'relácia '+esc(x.ses),'pozadie '+(x.hid?'áno':'nie'),'reštart '+(x.re?'áno':'nie')].join(' · ')}
    catch(e){return 'Posledný záznam: zatiaľ žiadny.'}}
  async function finish(r){
    if(rec!==r||r.done)return;r.done=true;clearInterval(r.tm);clearTimeout(r.fb2);clearTimeout(r.wd);
    let mut=false;try{mut=r.stream.getAudioTracks()[0].muted}catch(e){}
    const dur=r.dur||elapsed()/1000;if(!r.dur)r.dur=dur;diagSave(r,mut);
    tear(r);try{r.back&&r.back()}catch(e){}relWL();if(window.FX)FX.hold=false;
    const hid=r.why==='pozadie'||r.why==='pagehide',nw=Date.now();
    if(r.msg){rec=null;paintAll();return msg(r.msg)}
    if(!r.keep){rec=null;paintAll();return}
    const had=r.bytes>0&&r.chunks.length>0;
    if(dur<1&&had||(dur<1&&!r.chunks.length&&!hid)){rec=null;paintAll();return msg('Záznam je príliš krátky, neuložil som ho.')}
    if(!had){rec=null;paintAll();return msg(hid?'Appka odišla do pozadia skôr, než sa nahrávka stihla uložiť.':'Mikrofón neposlal žiadny zvuk, nič sa neuložilo.')}
    const blob=new Blob(r.chunks,{type:r.mime}),id='a'+nw.toString(36)+Math.random().toString(36).slice(2,6),ts=nw,p=peaks(r.pk);
    try{await tx(['b','q'],'readwrite',(b,q)=>{b.put({id,blob,mime:r.mime});if(blob.size<=UPMAX)q.put({id,op:'put'})})}
    catch(e){rec=null;paintAll();return msg(e&&e.name==='QuotaExceededError'?'Úložisko je plné, záznam sa neuložil.':'Záznam sa nepodarilo uložiť.')}
    const m={id,ts,dur:Math.round(dur*10)/10,mime:r.mime,size:blob.size};if(p)m.p=p;
    const e=H.entry(r.d,true);e.a=clean([...(e.a||[]),m]);e.ts=Date.now();
    rec=null;fresh=id;setTimeout(()=>{fresh=null},700);
    H.save();paintAll();H.refresh&&H.refresh();flush()}

  /* ---------- živá vlnka: bodky sa pri hlase menia na zaoblené čiarky a posúvajú doľava ---------- */
  function wave(cv){const r=rec;if(!r)return;const w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)return;
    const dpr=window.devicePixelRatio||1,W=Math.round(w*dpr),Hh=Math.round(h*dpr);
    if(cv.width!==W||cv.height!==Hh){cv.width=W;cv.height=Hh}
    const now=performance.now();if(!cv._c||now-cv._c.t>1000){const cs=getComputedStyle(cv);cv._c={t:now,g:cs.getPropertyValue('--gold').trim()||'#D9733F',a:cs.getPropertyValue('--ash').trim()||'#8A6248'}}
    const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);g.lineCap='round';
    const lw=4,cy=h/2,mx=h/2-lw/2-2,fr=Math.min(1,(now-r.lt)/TICK),n=Math.ceil(w/STEP)+2,hs=r.hist;
    for(let k=0;k<n;k++){const i=hs.length-1-k,v=i>=0?hs[i]:0,x=w-8-(k+fr)*STEP;if(x<-lw)break;
      const t=Math.max(0,Math.min(1,x/w)),L=v*mx,hot=v>.05;
      g.globalAlpha=(hot?.45:.3)+(hot?.55:.5)*Math.pow(t,.8);g.strokeStyle=hot?cv._c.g:cv._c.a;g.lineWidth=lw;
      g.beginPath();g.moveTo(x,cy-L);g.lineTo(x,cy+L);g.stroke()}
    g.globalAlpha=1}
  function loop(){raf=0;if(!rec)return;$$('.zwv').forEach(wave);raf=requestAnimationFrame(loop)}
  const go=()=>{if(rec&&!raf)raf=requestAnimationFrame(loop)};

  /* ---------- prehrávanie ---------- */
  function stopPlay(){try{au.pause()}catch(e){}if(cur){if(cur.url)URL.revokeObjectURL(cur.url);cur.back&&cur.back()}cur=null;au.removeAttribute('src');paintRows()}
  async function play(id,d){
    if(cur&&cur.id===id&&!cur.load){au.paused?au.play().catch(()=>stopPlay()):au.pause();return paintRows()}
    stopPlay();if(rec)return;
    const e=H.entry(d),m=e&&(e.a||[]).find(x=>x.id===id);if(!m)return;
    cur={id,d,dur:m.dur,load:true};paintRows();
    let row;try{row=await getB(id)}catch(x){row=null}
    if(!row){
      if(!H.on())return fail(id,'Tento záznam je z iného zariadenia. Zapni synchronizáciu, aby sa stiahol.');
      if(!navigator.onLine)return fail(id,'Záznam sa ešte nestiahol. Pripoj sa na internet a skús znova.');
      try{row=await download(m)}catch(x){return fail(id,x&&x.message==='nie'?'Záznam ešte nie je na serveri. Skús o chvíľu.':x&&x.message==='akcia'?'Server ešte nevie ukladať záznamy. Skús neskôr.':'Záznam sa ešte nestiahol. Skontroluj pripojenie a skús znova.')}}
    if(!cur||cur.id!==id)return;
    cur.load=false;cur.url=URL.createObjectURL(row.blob);cur.back=session('playback');au.src=cur.url;
    try{await au.play()}catch(x){return fail(id,'Záznam sa nepodarilo prehrať.')}
    paintRows()}
  function fail(id,t){if(cur&&cur.id===id){if(cur.url)URL.revokeObjectURL(cur.url);cur.back&&cur.back();cur=null}paintRows();msg(t)}
  au.onended=()=>{stopPlay()};au.onpause=()=>{if(cur&&!au.ended)paintRows()};au.onplay=()=>paintRows();
  au.ontimeupdate=()=>{if(!cur)return;const f=Math.min(1,au.currentTime/(cur.dur||au.duration||1));
    $$('.zrow[data-id="'+cur.id+'"] .zbar').forEach(b=>prog(b,f))};
  function prog(b,f){b.style.setProperty('--r',((1-f)*100).toFixed(1)+'%');const i=b.querySelector('i');if(i)i.style.transform='scaleX('+f.toFixed(3)+')'}
  au.onerror=()=>{if(cur&&!cur.load)fail(cur.id,'Záznam sa nepodarilo prehrať.')};

  /* ---------- mazanie s návratom späť ---------- */
  function tomb(m){H.S().deleted=H.S().deleted||{};H.S().deleted['audio:'+m.id]=Date.now();
    const t=setTimeout(()=>commit(m.id),5500);pend.set(m.id,{m,t})}
  async function commit(id){const p=pend.get(id);if(!p)return;clearTimeout(p.t);pend.delete(id);
    if(!H.S().deleted['audio:'+id])return;
    try{await tx(['b','q'],'readwrite',(b,q)=>{b.delete(id);q.put({id,op:'del'})})}catch(e){}flush()}
  const commitAll=()=>[...pend.keys()].forEach(commit);
  function del(id,d){const e=H.entry(d),i=e?(e.a||[]).findIndex(x=>x.id===id):-1;if(i<0)return;
    if(cur&&cur.id===id)stopPlay();
    const m=e.a.splice(i,1)[0];if(!e.a.length)delete e.a;e.ts=Date.now();H.tidy(e);tomb(m);H.save();paintAll();H.refresh&&H.refresh();
    H.snack('Záznam zmazaný',()=>{const x=H.entry(d,true);m.r=Date.now();x.a=clean([...(x.a||[]),m]);x.ts=Date.now();
      const p=pend.get(id);if(p){clearTimeout(p.t);pend.delete(id)}delete H.S().deleted['audio:'+id];H.save();paintAll();H.refresh&&H.refresh()})}
  /* celý zápis sa maže naraz */
  function drop(z){(z.a||[]).forEach(tomb)}
  function undrop(z){const t=Date.now();z.a=clean((z.a||[]).map(m=>{const p=pend.get(m.id);if(p){clearTimeout(p.t);pend.delete(m.id)}delete H.S().deleted['audio:'+m.id];return {...m,r:t}}));if(!z.a.length)delete z.a}

  /* ---------- server: fronta nahrávania, sťahovanie ---------- */
  const b64=async blob=>{const u=new Uint8Array(await blob.arrayBuffer());let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return btoa(s)};
  const unb64=(s,mime)=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return new Blob([u],{type:mime})};
  async function download(m){
    let j;try{j=await H.call('aget',{id:m.id})}catch(e){throw new Error(/akcia/.test(e.message)?'akcia':/nie/.test(e.message)?'nie':'siet')}
    if(!j||typeof j.audio!=='string')throw new Error('nie');
    const row={id:m.id,blob:unb64(j.audio,m.mime),mime:m.mime};
    try{await tx('b','readwrite',s=>s.put(row))}catch(e){}return row}
  async function flush(){
    if(flushing||!H||!H.on()||!navigator.onLine||Date.now()<offUntil)return;flushing=true;
    try{for(const q of await allQ()){
      if(pend.has(q.id))continue; // zmazanie ešte možno vrátiť späť
      if(q.op==='put'){const row=await getB(q.id);
        if(row){const r=await H.call('aput',{id:q.id,mime:row.mime,audio:await b64(row.blob)}).catch(e=>{if(/velke|mime|id/.test(e.message))return {ok:1};throw e});if(!r)continue}
        await tx('q','readwrite',s=>s.delete(q.id))}
      else await H.call('adel',{id:q.id}).then(()=>tx('q','readwrite',s=>s.delete(q.id)))}
    }catch(e){if(/akcia/.test(String(e&&e.message)))offUntil=Date.now()+30*6e4} // starý server: záznamy ostanú u nás, skúsi sa neskôr
    flushing=false}
  /* po každej synchronizácii: odložené nahrávania, upratanie blobov zmazaných inde, sťahovanie posledných 7 dní */
  async function sync(){try{
    if(!H)return;await flush();
    const S=H.S(),ref=new Set();S.journal.forEach(e=>(e.a||[]).forEach(m=>ref.add(m.id)));
    const have=await keysB();
    for(const id of have)if(!ref.has(id)&&S.deleted['audio:'+id]&&!pend.has(id))await tx(['b','q'],'readwrite',(b,q)=>{b.delete(id);q.delete(id)});
    if(H.on()&&navigator.onLine&&Date.now()>=offUntil){const lim=H.today7();let n=0;
      for(const e of S.journal)if(e.d>=lim)for(const m of e.a||[])if(!have.includes(m.id)&&n<3&&S.deleted['audio:'+m.id]==null){n++;
        try{await download(m)}catch(x){if(x.message==='akcia')offUntil=Date.now()+30*6e4}}}
    paintRows()}catch(e){}}

  /* ---------- vykresľovanie ---------- */
  const ic=p=>`<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">${p?'<path d="M2 1h3v10H2zM7 1h3v10H7z" fill="currentColor"/>':'<path d="M2.5 1L10.5 6L2.5 11z" fill="currentColor"/>'}</svg>`;
  function html(el){
    const d=el.dataset.d,e=H.entry(d),a=e&&e.a||[],can=el.dataset.rec==='1';
    if(!a.length&&!can&&!(rec&&rec.d===d))return '';
    const live=rec&&rec.d===d;
    const ctl=!can?'':live?`<div class="zctl zrc"><canvas class="zwv" aria-hidden="true"></canvas><div class="zr2"><button class="zb zgrey" data-z="cancel">Zahodiť</button><span class="zt" role="timer">${mmss(elapsed()/1000)}</span><button class="zsave" data-z="stop" aria-label="Uložiť"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div></div>`
      :`<div class="zctl"><button class="zmicw" data-z="rec"><span class="zmic"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></span><span>Nahrať hlas</span></button></div>`;
    const bars=p=>[...p].map(c=>`<b style="height:${Math.max(14,Math.round(parseInt(c,36)/35*100))}%"></b>`).join('');
    return `<span class="zh">Hlasový záznam</span>${ctl}${a.map(m=>{const pl=cur&&cur.id===m.id,on=pl&&!cur.load&&!au.paused;
      return `<div class="zrow${pl?' on':''}${m.id===fresh&&!still()?' zn':''}" data-id="${esc(m.id)}"><button class="zp" data-z="play" aria-label="${on?'Pozastaviť':'Prehrať'}">${pl&&cur.load?'<span class="zw">…</span>':ic(on)}</button>
        ${m.p?`<span class="zbar zpkw" data-z="seek"><span class="zpk">${bars(m.p)}</span><span class="zpk zf">${bars(m.p)}</span></span>`:'<span class="zbar" data-z="seek"><i></i></span>'}<span class="zl">${mmss(m.dur)}</span><span class="zm">${hm(m.ts)}</span><button class="zx" data-z="del">Zmazať</button></div>`}).join('')}`}
  function fill(el){if(!H||!el)return;el.innerHTML=html(el);
    el.onclick=ev=>{const b=ev.target.closest('[data-z]');if(!b||!el.contains(b))return;const z=b.dataset.z,row=b.closest('.zrow'),id=row&&row.dataset.id;
      if(z==='rec')start();else if(z==='stop')end(true,'uložiť');else if(z==='cancel')end(false,'zahodiť');
      else if(z==='play')play(id,el.dataset.d);else if(z==='del')del(id,el.dataset.d);
      else if(z==='seek'&&cur&&cur.id===id&&!cur.load){const r=b.getBoundingClientRect();try{au.currentTime=Math.max(0,Math.min(1,(ev.clientX-r.left)/r.width))*(cur.dur||au.duration||0)}catch(x){}}};
    paintRows();go();$$('.zwv').forEach(wave)}
  function paintAll(){$$('.zv').forEach(fill)}
  function paintRows(){$$('.zrow').forEach(r=>{const pl=cur&&cur.id===r.dataset.id,on=pl&&!cur.load&&!au.paused;r.classList.toggle('on',!!pl);
    const p=r.querySelector('.zp');if(p){p.innerHTML=pl&&cur.load?'<span class="zw">…</span>':ic(on);p.setAttribute('aria-label',on?'Pozastaviť':'Prehrať')}
    const f=pl&&cur.dur?Math.min(1,au.currentTime/cur.dur):0;prog(r.querySelector('.zbar'),f)})}

  /* appka v pozadí alebo zatvorená: nahrávka sa uloží, čo je hotové; čakajúce zmazania sa potvrdia */
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){end(true,'pozadie');commitAll()}else if(rec)getWL()});
  addEventListener('pagehide',()=>{end(true,'pagehide');commitAll()});
  addEventListener('online',()=>{sync()});
  return {init:h=>{H=h},fill,sync,clean,merge,drop,undrop,flush,diag,retry:()=>{offUntil=0},get busy(){return !!rec},_s:()=>({rec,cur,pend})};
})();
