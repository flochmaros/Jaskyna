/* Hlasový denník. Záznamy (blob) žijú v IndexedDB, v zápise je len popis: a:[{id,ts,dur,mime,size[,r]}].
   Dve zariadenia spoja záznamy toho istého dňa zjednotením podľa id; zmazaný záznam nechá stopu S.deleted['audio:'+id]
   (r = čas vrátenia späť; stopa platí len vtedy, keď je novšia než r). Server dostáva každý záznam raz (akcie aput/aget/adel).
   API: Zvuk.init({...}), Zvuk.fill(el), Zvuk.sync(), Zvuk.clean(a), Zvuk.merge(a,b,del), Zvuk.drop(z), Zvuk.undrop(z). */
window.Zvuk=(()=>{
  const MAX=300000,UPMAX=4e6,MIME=/^audio\/(mp4|webm|ogg|aac|mpeg)$/,ID=/^[\w-]{1,40}$/;
  let H=null,db=null,rec=null,cur=null,starting=false,flushing=false,offUntil=0;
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
      if(Number.isFinite(x.r)&&x.r>0)m.r=x.r;o.push(m)});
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
  async function start(){
    if(rec||starting)return;
    if(!window.MediaRecorder||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)return msg('Tento prehliadač nevie nahrávať zvuk.');
    stopPlay();starting=true;const back=session('play-and-record');let stream;
    try{stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}})}
    catch(e){starting=false;back();const n=e&&e.name;
      return msg(n==='NotAllowedError'||n==='SecurityError'?'Mikrofón nie je povolený. Povoľ ho v nastaveniach prehliadača a skús znova.':n==='NotFoundError'?'Nenašiel som mikrofón.':'Mikrofón sa nepodarilo zapnúť.')}
    starting=false;
    try{
      if(window.FX)FX.hold=true;
      const mt=['audio/mp4','audio/webm;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(t));
      const mr=new MediaRecorder(stream,mt?{mimeType:mt,audioBitsPerSecond:32000}:{audioBitsPerSecond:32000});
      const r=rec={mr,stream,chunks:[],d:H.today(),t0:0,back,mime:((mr.mimeType||mt||'audio/webm').split(';')[0]),keep:true,lvl:0};
      mr.ondataavailable=e=>{if(e.data&&e.data.size)r.chunks.push(e.data)};
      mr.onstart=()=>{r.t0=performance.now()};
      mr.onstop=()=>finish(r);mr.onerror=()=>end(true);
      stream.getTracks().forEach(t=>t.addEventListener('ended',()=>end(true)));
      try{const AC=window.AudioContext||window.webkitAudioContext,c=new AC(),an=c.createAnalyser();an.fftSize=512;
        c.createMediaStreamSource(stream).connect(an);r.ac=c;r.an=an;r.buf=new Uint8Array(an.fftSize)}catch(e){}
      mr.start(1000);r.t0=performance.now();
      r.tm=setInterval(tick,120);paintAll();
    }catch(e){abort(stream,back);rec=null;if(window.FX)FX.hold=false;paintAll();msg('Nahrávanie sa nepodarilo spustiť.')}
  }
  function abort(stream,back){try{stream&&stream.getTracks().forEach(t=>t.stop())}catch(e){}try{back&&back()}catch(e){}}
  const elapsed=()=>rec?performance.now()-rec.t0:0;
  function tick(){if(!rec)return;const ms=elapsed();
    if(rec.an){rec.an.getByteTimeDomainData(rec.buf);let s=0;for(const v of rec.buf){const x=(v-128)/128;s+=x*x}rec.lvl=Math.min(1,Math.sqrt(s/rec.buf.length)*4)}
    $$('.zv .zt').forEach(e=>e.textContent=mmss(ms/1000)+' / 5:00');$$('.zv .zlvl i').forEach(e=>e.style.transform='scaleX('+(rec.lvl||.02).toFixed(2)+')');
    if(ms>=MAX)end(true)}
  function end(keep){if(!rec)return;const r=rec;if(!keep)r.keep=false;
    if(r.ending)return;r.ending=true;r.dur=elapsed()/1000;
    try{r.mr.state!=='inactive'?r.mr.stop():finish(r)}catch(e){finish(r)}}
  async function finish(r){
    if(rec!==r||r.done)return;r.done=true;clearInterval(r.tm);
    abort(r.stream,r.back);try{r.ac&&r.ac.close()}catch(e){}if(window.FX)FX.hold=false;rec=null;paintAll();
    if(!r.keep)return;
    const dur=r.dur||elapsed()/1000;
    if(!r.chunks.length||dur<1)return msg('Záznam je príliš krátky, neuložil som ho.');
    const blob=new Blob(r.chunks,{type:r.mime}),id='a'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),ts=Date.now();
    try{await tx(['b','q'],'readwrite',(b,q)=>{b.put({id,blob,mime:r.mime});if(blob.size<=UPMAX)q.put({id,op:'put'})})}
    catch(e){return msg(e&&e.name==='QuotaExceededError'?'Úložisko je plné, záznam sa neuložil.':'Záznam sa nepodarilo uložiť.')}
    const e=H.entry(r.d,true);e.a=clean([...(e.a||[]),{id,ts,dur:Math.round(dur*10)/10,mime:r.mime,size:blob.size}]);e.ts=Date.now();
    H.save();paintAll();H.refresh&&H.refresh();flush()}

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
    $$('.zrow[data-id="'+cur.id+'"] .zbar i').forEach(e=>e.style.transform='scaleX('+f.toFixed(3)+')')};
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
    const ctl=!can?'':live?`<div class="zctl"><button class="zb zstop" data-z="stop" aria-label="Zastaviť a uložiť"><i class="zdot"></i><span class="zt">${mmss(elapsed()/1000)} / 5:00</span></button><span class="zlvl"><i></i></span><button class="zb zgrey" data-z="cancel">Zahodiť</button><button class="zb" data-z="stop">Uložiť</button></div>`
      :`<div class="zctl"><button class="zb" data-z="rec">Nahrať hlas</button></div>`;
    return `<span class="zh">Hlasový záznam</span>${ctl}${a.map(m=>{const pl=cur&&cur.id===m.id,on=pl&&!cur.load&&!au.paused;
      return `<div class="zrow${pl?' on':''}" data-id="${esc(m.id)}"><button class="zp" data-z="play" aria-label="${on?'Pozastaviť':'Prehrať'}">${pl&&cur.load?'<span class="zw">…</span>':ic(on)}</button>
        <span class="zbar" data-z="seek"><i></i></span><span class="zl">${mmss(m.dur)}</span><span class="zm">${hm(m.ts)}</span><button class="zx" data-z="del">Zmazať</button></div>`}).join('')}`}
  function fill(el){if(!H||!el)return;el.innerHTML=html(el);
    el.onclick=ev=>{const b=ev.target.closest('[data-z]');if(!b||!el.contains(b))return;const z=b.dataset.z,row=b.closest('.zrow'),id=row&&row.dataset.id;
      if(z==='rec')start();else if(z==='stop')end(true);else if(z==='cancel')end(false);
      else if(z==='play')play(id,el.dataset.d);else if(z==='del')del(id,el.dataset.d);
      else if(z==='seek'&&cur&&cur.id===id&&!cur.load){const r=b.getBoundingClientRect();try{au.currentTime=Math.max(0,Math.min(1,(ev.clientX-r.left)/r.width))*(cur.dur||au.duration||0)}catch(x){}}};
    paintRows()}
  function paintAll(){$$('.zv').forEach(fill)}
  function paintRows(){$$('.zrow').forEach(r=>{const pl=cur&&cur.id===r.dataset.id,on=pl&&!cur.load&&!au.paused;r.classList.toggle('on',!!pl);
    const p=r.querySelector('.zp');if(p){p.innerHTML=pl&&cur.load?'<span class="zw">…</span>':ic(on);p.setAttribute('aria-label',on?'Pozastaviť':'Prehrať')}
    const f=pl&&cur.dur?Math.min(1,au.currentTime/cur.dur):0;r.querySelector('.zbar i').style.transform='scaleX('+f.toFixed(3)+')'})}

  /* appka v pozadí alebo zatvorená: nahrávka sa uloží, čo je hotové; čakajúce zmazania sa potvrdia */
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){end(true);commitAll()}});
  addEventListener('pagehide',()=>{end(true);commitAll()});
  addEventListener('online',()=>{sync()});
  return {init:h=>{H=h},fill,sync,clean,merge,drop,undrop,flush,retry:()=>{offUntil=0},get busy(){return !!rec},_s:()=>({rec,cur,pend})};
})();
