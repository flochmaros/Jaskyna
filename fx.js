/* Zvuky (čisté WebAudio) a animácie odmien. API: FX.task, all, streak, milestone, isMilestone, muted, night.
   Nič odtiaľto nesmie vyhodiť výnimku: odškrtnutie úlohy je dôležitejšie ako zvonček. */
(function(){
  const KEY='jaskyna-zvuk',LOUD='jaskyna-zvuk-ticho',MAX=40;
  const safe=f=>(...a)=>{try{return f(...a)}catch(e){}};
  const rnd=(a,b)=>a+Math.random()*(b-a);
  const still=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* iPhone nepozná navigator.vibrate, ťukne však pri prepnutí systémového prepínača. Pri úlohe ho prepína priamo prst
     (neviditeľný .hap v index.html), tu sa prepína zo skriptu: ide to na iOS 17.4 až 26.4, inde sa nič nestane. */
  const SW='switch' in HTMLInputElement.prototype;
  const tick=()=>{const l=document.createElement('label');l.style.display='none';l.innerHTML='<input type="checkbox" switch>';document.head.appendChild(l);l.click();l.remove()};
  const buzz=safe((p,finger)=>{
    if(navigator.vibrate){navigator.vibrate(p);return}
    if(!SW||finger)return;
    [].concat(p).reduce((t,ms,i)=>{if(i%2===0)t?setTimeout(safe(tick),t):tick();return t+ms},0)});
  let muted=false,night=false,loud=false,hold=false; // hold: počas nahrávania mikrofónu ticho
  try{muted=localStorage.getItem(KEY)==='0';loud=localStorage.getItem(LOUD)==='1'}catch(e){}

  /* ---------- zvukový kontext ---------- */
  let ac=null,dry,wet,noise;
  // 'ambient': nevypne hudbu na pozadí a rešpektuje tichý režim iPhonu, 'playback' hrá aj v ňom, ale hudbu preruší
  const session=safe(()=>{if(navigator.audioSession)navigator.audioSession.type=loud?'playback':'ambient'});
  function ctx(){
    if(ac&&ac.state!=='closed')return ac;
    session();
    ac=new (window.AudioContext||window.webkitAudioContext)();
    const sr=ac.sampleRate,lim=ac.createDynamicsCompressor();
    lim.threshold.value=-14;lim.knee.value=10;lim.ratio.value=6;lim.attack.value=.004;lim.release.value=.2;
    lim.connect(ac.destination);
    dry=ac.createGain();dry.connect(lim);
    // krátka ozvena jaskyne, vyrobená zo šumu
    const ir=ac.createBuffer(2,Math.floor(sr*1.3),sr);
    for(let c=0;c<2;c++){const d=ir.getChannelData(c);let lp=0;
      for(let i=0;i<d.length;i++){lp+=((Math.random()*2-1)-lp)*.35;d[i]=lp*Math.pow(1-i/d.length,3.2)}}
    const rev=ac.createConvolver();rev.buffer=ir;wet=ac.createGain();wet.gain.value=.22;wet.connect(rev);rev.connect(lim);
    noise=ac.createBuffer(1,sr,sr);const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
    return ac;
  }
  // iOS: kontext sa odomkne len v geste a po návrate z pozadia býva 'interrupted'
  const wake=safe(()=>{if(muted||hold)return;const c=ctx();if(c.state!=='running'){const p=c.resume();p&&p.catch&&p.catch(()=>{})}});
  ['touchend','click','keydown'].forEach(e=>document.addEventListener(e,wake,{capture:true,passive:true}));
  // iOS po návrate z pozadia občas tvrdí, že kontext beží, a pritom mlčí: zahodiť a pri ďalšom dotyku vyrobiť nový
  const drop=safe(()=>{const c=ac;ac=null;if(c&&c.state!=='closed')c.close().catch(()=>{})});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)drop()});

  // f(čas, výstup); keď kontext ešte spí, počká naň, ale starý zvuk po chvíli zahodí
  const play=safe((delay,f)=>{
    if(muted||hold)return;
    const c=ctx(),asked=performance.now();
    const go=safe(()=>{
      const late=(performance.now()-asked)/1000;if(muted||hold||late>2||ac!==c)return; // prvé prebudenie zvuku na iPhone trvá aj vyše pol sekundy
      const out=c.createGain();out.gain.value=night?.4:.75;
      // v noci zastretejšie
      const lp=c.createBiquadFilter();lp.type='lowpass';lp.Q.value=.3;lp.frequency.value=night?2600:9000;
      out.connect(lp);lp.connect(dry);lp.connect(wet);
      f(c.currentTime+.005+Math.max(0,delay-late),out)});
    if(c.state==='running')go();else{const p=c.resume();p&&p.then&&p.then(go,()=>{})}
  });

  /* ---------- nástroje ---------- */
  function tone(out,f,t,len,vol,o={}){
    const os=ac.createOscillator(),g=ac.createGain();os.type=o.type||'sine';os.frequency.value=f;
    g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(vol,t+(o.at||.006));g.gain.exponentialRampToValueAtTime(.0001,t+len);
    os.connect(g);g.connect(out);os.start(t);os.stop(t+len+.02)}
  function hiss(out,t,len,type,f0,f1,vol,at){
    const s=ac.createBufferSource(),b=ac.createBiquadFilter(),g=ac.createGain();s.buffer=noise;s.loop=true;
    b.type=type;b.Q.value=.7;b.frequency.setValueAtTime(f0,t);b.frequency.exponentialRampToValueAtTime(f1,t+len);
    g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(vol,t+at);g.gain.exponentialRampToValueAtTime(.0001,t+len);
    s.connect(b);b.connect(g);g.connect(out);s.start(t,Math.random()*.6);s.stop(t+len+.02)}
  // cvaknutie ako korunka hodiniek: tvrdý dotyk a malé drevené telo
  function click(out,t){hiss(out,t,.022,'highpass',2800,2800,.5,.001);tone(out,night?150:210,t,.05,.3,{at:.002})}
  // mäkký zvon: základ, jemne rozladený dvojník a krátky kovový podtón, ktorý vo výške slabne
  function bell(out,f,t,len,vol){
    const hi=Math.min(1,700/f);
    tone(out,f,t,len,vol);tone(out,f*1.003,t,len*.8,vol*.35);
    tone(out,f*2,t,len*.45,vol*.14*hi);tone(out,f*2.76,t,len*.22,vol*.2*hi,{at:.002})}
  const oct=f=>night?f/2:f;

  // C dur pentatonika C5 až G6, vyššie už nejde
  const SCALE=[523.25,587.33,659.25,783.99,880,1046.5,1174.66,1318.51,1567.98];
  function note(i,n){
    const L=SCALE.length-1;i=Math.max(1,Math.floor(+i)||1);n=Math.max(i,Math.floor(+n)||1);
    if(n===1)return SCALE[3];
    return SCALE[n<=L+1?i-1:Math.round((i-1)/(n-1)*L)]}

  // väčšie zvuky sa radia za seba, aby sa úloha + séria + všetko nezliali do jedného akordu
  let busy=0;
  function queue(len){const now=performance.now(),d=Math.min(1500,Math.max(0,busy-now));busy=now+d+len;return d}

  /* ---------- plátno na častice ---------- */
  let layer=null,live=0;
  const CSS=`
  .fx-layer{position:fixed;inset:0;z-index:9000;pointer-events:none;overflow:hidden;contain:strict}
  .fx-p{position:absolute;left:0;top:0;pointer-events:none;will-change:transform,opacity}
  .fx-p svg{display:block;overflow:visible}
  .fx-dot{width:4px;height:4px;margin:-2px 0 0 -2px;border-radius:50%;background:var(--gold)}
  .fx-line{width:9px;height:1.5px;margin:-.75px 0 0 -4.5px;border-radius:1px;background:var(--gold)}
  .fx-ring{width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;border:1px solid var(--gold)}
  .fx-fall{width:110px;height:1.5px;border-radius:1px;background:linear-gradient(90deg,transparent,var(--star,var(--ivory)))}
  .fx-bird path{fill:none;stroke:var(--ridge2);stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
  .fx-fire{width:76px;margin:-30px 0 0 -38px;text-align:center;color:var(--gold);font-size:15px;font-weight:500;line-height:1.2}
  .fx-fire svg{width:34px;height:42px;margin:0 auto 3px}
  .fx-fire b{display:inline-block;font-weight:500;padding:1px 9px;border-radius:10px;background:var(--raise);white-space:nowrap}
  .fx-out{fill:var(--ember)} .fx-in{fill:var(--orb)}
  .fx-dot.fx-hot{background:var(--ember)}
  .fx-ms{position:fixed;inset:0;z-index:9100;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;cursor:pointer;
    padding:calc(env(safe-area-inset-top) + 24px) 28px calc(env(safe-area-inset-bottom) + 24px);color:var(--ivory);overflow:hidden;
    background:linear-gradient(to bottom,var(--sky1),var(--sky2) 62%,var(--black))}
  .fx-ms>*{position:relative}
  .fx-ms .fx-bat{width:min(168px,24vh);height:min(168px,24vh);margin-bottom:10px;display:flex;align-items:center;justify-content:center}
  .fx-ms .fx-bat svg{width:100%;height:100%;display:block;overflow:visible}
  .fx-ms .fx-num{font-size:min(132px,21vh);line-height:1;font-weight:300;letter-spacing:-.03em;color:var(--gold)}
  .fx-ms .fx-days{font-size:20px;margin-top:4px}
  .fx-ms .fx-txt{font-size:17px;line-height:1.45;max-width:310px;margin-top:20px;text-wrap:balance}
  .fx-ms button{margin-top:34px;min-height:46px;padding:0 30px;border:1px solid var(--gold);border-radius:23px;color:var(--gold);background:none;font:inherit;font-size:16px;cursor:pointer}
  @media (max-height:520px){.fx-ms .fx-txt{margin-top:10px}.fx-ms button{margin-top:16px}}`;
  function style(){if(document.getElementById('fx-css'))return;const s=document.createElement('style');s.id='fx-css';s.textContent=CSS;document.head.appendChild(s)}
  // koľko častíc si smie vziať ďalší efekt: vždy najviac polovicu voľných, takže aj desiata rýchla úloha niečo dostane
  const room=want=>Math.max(0,Math.min(want,Math.ceil((MAX-live)/2)));
  function put(cls,frames,opt,html,weight=1){
    if(!layer||!layer.isConnected){layer=document.createElement('div');layer.className='fx-layer';layer.setAttribute('aria-hidden','true');document.body.appendChild(layer);live=0}
    const e=document.createElement('span'),home=layer;e.className='fx-p '+cls;if(html)e.innerHTML=html;home.appendChild(e);live+=weight;
    const a=e.animate(frames,{fill:'both',...opt});
    a.onfinish=a.oncancel=()=>{if(!e.isConnected)return;e.remove();if(home!==layer)return;live-=weight;if(live<=0){layer.remove();layer=null;live=0}};
    return e}
  const at=(x,y,more='')=>`translate(${x.toFixed(1)}px,${y.toFixed(1)}px) ${more}`;
  function centre(el){
    if(!el||!el.getBoundingClientRect)return null;
    const r=el.getBoundingClientRect();return r.width||r.height?{x:r.left+r.width/2,y:r.top+r.height/2}:null}

  const FLAME='<svg viewBox="0 0 34 42"><path class="fx-out" d="M18 1c2 8 13 13 13 25a14 14 0 0 1-28 1c0-7 4-10 6-16 2 2 3 4 3 7 4-4 7-10 6-17z"/><path class="fx-in" d="M17.500 22c1 4 6 6 6 11a6.500 6.500 0 0 1-13 0c0-4 5-6 7-11z"/></svg>';

  function sparks(c,count,reach){
    const turn=rnd(0,6.28);
    for(let k=0;k<count;k++){
      const a=turn+k/count*6.283+rnd(-.2,.2),r=reach*rnd(.7,1.1),deg=`rotate(${(a*57.3).toFixed(0)}deg)`,cos=Math.cos(a),sin=Math.sin(a);
      put(k%2?'fx-dot':'fx-line',[
        {transform:at(c.x+cos*9,c.y+sin*9,deg+' scale(.4)'),opacity:0},
        {transform:at(c.x+cos*r*.7,c.y+sin*r*.7,deg+' scale(1)'),opacity:1,offset:.65},
        {transform:at(c.x+cos*r,c.y+sin*r+7,deg+' scale(.2)'),opacity:0}],
        {duration:rnd(480,680),easing:'cubic-bezier(.15,.7,.3,1)'})}}

  function dial(all){const d=document.getElementById('dial');if(!d)return;
    d.classList.remove('glow','all');void d.offsetWidth;d.classList.add('glow');if(all)d.classList.add('all')}

  /* ---------- odmeny ---------- */
  function task(el,i,n){
    buzz(12,el&&el.classList.contains('hap'));queue(200);
    play(0,(t,out)=>{const f=oct(note(i,n));click(out,t);bell(out,f,t+.04,.95,.42);bell(out,f*1.5,t+.1,.7,.13)});
    const row=el&&el.closest&&el.closest('.task');if(row)row.classList.add('flash');
    dial(false);
    const c=centre(el);if(!c||still())return;style();
    if(room(2))put('fx-ring',[{transform:at(c.x,c.y,'scale(.9)'),opacity:.9},{transform:at(c.x,c.y,'scale(2.3)'),opacity:0}],{duration:620,easing:'cubic-bezier(.2,.7,.3,1)'});
    sparks(c,room(i>=n&&n>1?10:7),i>=n&&n>1?36:28);
  }

  function birds(){
    const W=innerWidth,H=innerHeight,dir=Math.random()<.5?1:-1,y0=Math.min(H*.11,84),n=Math.min(7,Math.floor(room(21)/3)),T=W>700?5200:3800;
    for(let k=0;k<n;k++){
      const row=Math.ceil(k/2),side=k%2?1:-1,size=rnd(.8,1.15)*(W>700?1.25:1),off=-dir*row*rnd(25,32)*size,y=y0+side*row*rnd(11,15)*size;
      const x0=dir>0?-40:W+40,x1=dir>0?W+140:-140;
      // oblúk: stúpanie nad horami a späť do kopcov
      const e=put('fx-bird',[0,.25,.5,.75,1].map(p=>({transform:at(x0+(x1-x0)*p+off,y+24-Math.sin(p*2.6)*34,`scale(${size.toFixed(2)})`),opacity:p===0||p===1?0:.9})),
        {duration:T,delay:row*50,easing:'linear'},'<svg width="22" height="12" viewBox="-11 -6 22 12"><path d="M-10-1.500Q-5.500-6 0 1Q5.500-6 10-1.500"/></svg>',3);
      const wing=e.querySelector('path').animate([{transform:'scaleY(1.15)'},{transform:'scaleY(-.55)'}],{duration:rnd(190,250),iterations:Math.ceil(T/190),direction:'alternate',easing:'ease-in-out'});
      wing.currentTime=rnd(0,400);
    }}
  function falling(){
    const W=innerWidth,H=innerHeight,n=room(8);
    for(let k=0;k<n;k++){
      const x=W*(.15+.95*(k+rnd(.1,.9))/n),y=rnd(.02,.2)*H,d=rnd(.8,1.3)*Math.min(W*.5,360),a=rnd(152,158),r=a/57.3,rot=`rotate(${a.toFixed(0)}deg)`,s=rnd(.6,1.05).toFixed(2);
      const p=q=>at(x+Math.cos(r)*d*q,y+Math.sin(r)*d*q,`${rot} scaleX(${q===0?.2:s})`);
      put('fx-fall',[{transform:p(0),opacity:0},{transform:p(.3),opacity:1,offset:.3},{transform:p(1),opacity:0}],
        {duration:rnd(900,1300),delay:k*170+rnd(0,120),easing:'cubic-bezier(.3,.5,.5,1)'})}}

  function all(){
    const d=queue(900);buzz([12,60,12,60,24]);
    play(d/1000,(t,out)=>{
      [523.25,659.25,783.99,1046.5].forEach((f,i)=>bell(out,oct(f),t+i*.12,1.5,.34));
      [261.63,392,659.25].forEach(f=>tone(out,oct(f)*(night?2:1),t+.4,2.2,.1,{at:.25}))});
    dial(true);
    if(still())return;style();
    night?falling():birds();
  }

  const days=n=>n===1?'deň':n>=2&&n<=4?'dni':'dní';

  function streak(n,el){
    n=Math.max(1,Math.floor(+n)||1);
    const d=queue(650);buzz([8,40,16]);
    play(d/1000,(t,out)=>{
      // škrtnutie, rozhorenie, praskanie a pod tým teplý akord
      hiss(out,t,.09,'bandpass',2600,1400,.35,.004);
      hiss(out,t+.05,.85,'lowpass',280,1100,.75,.22);
      for(let k=0;k<5;k++)hiss(out,t+.2+k*.11+rnd(0,.07),.018,'bandpass',rnd(1200,2400),1200,rnd(.15,.35),.001);
      [196,261.63,329.63,392].forEach((f,k)=>tone(out,f,t+.14+k*.03,1.5,.17,{at:.16}));
      bell(out,oct(783.99),t+.34,1.1,.16)});
    if(still())return;style();
    const c=centre(el)||{x:innerWidth/2,y:innerHeight*.3},x=Math.min(innerWidth-44,Math.max(44,c.x)),y=Math.max(96,c.y);
    put('fx-fire',[
      {transform:at(x,y,'scale(.2)'),opacity:0},
      {transform:at(x,y-34,'scale(1.15)'),opacity:1,offset:.2},
      {transform:at(x,y-38,'scale(1)'),opacity:1,offset:.32},
      {transform:at(x,y-42,'scale(1)'),opacity:1,offset:.8},
      {transform:at(x,y-60,'scale(.9)'),opacity:0}],{duration:1500,easing:'ease-out'},FLAME+`<b>${n} ${days(n)}</b>`,5);
    for(let k=0,m=room(7);k<m;k++){const sx=x+rnd(-12,12);
      put('fx-dot fx-hot',[{transform:at(sx,y-20,'scale(.3)'),opacity:0},{transform:at(sx+rnd(-14,14),y-60,'scale(.9)'),opacity:1,offset:.4},{transform:at(sx+rnd(-30,30),y-rnd(85,120),'scale(.2)'),opacity:0}],
        {duration:rnd(800,1200),delay:rnd(100,420),easing:'ease-out'})}
  }

  const MS={
    3:'Raz je náhoda, dvakrát šťastie. Trikrát už Ušiak zdvihol jedno ucho.',
    7:'Celý týždeň. Ušiak sa kvôli tebe zobudil aj cez deň.',
    14:'Dva týždne. Lenivosť si balí kufre a hľadá iný podnájom.',
    30:'Mesiac. Výhovorky podali hromadnú výpoveď.',
    50:'Polstovka. Ušiak tlieska krídlami a trochu pri tom spadol.',
    100:'Stovka! Ušiak ti vyškriabal meno do steny jaskyne.',
    150:'Kvaple rastú milimeter za desať rokov. Ty si o dosť rýchlejší.',
    200:'V jaskyni sa o tebe už rozprávajú legendy. Väčšinou hore nohami.',
    365:'Zem stihla obehnúť Slnko. Ty si stihol všetko ostatné.'};
  const MORE=['Ušiakovi došli slová. A to je inak dosť ukecaný.','Toto číslo už musel Ušiak počítať aj na prstoch na nohách.','Jaskyňa zvažuje, že ti postaví sochu. Zatiaľ z guána.'];
  const isMilestone=n=>n in MS||(n>365&&n%100===0);

  let shut=null;
  function milestone(n){
    n=Math.max(1,Math.floor(+n)||1);
    const d=queue(1600);
    setTimeout(safe(()=>show(n)),d);
  }
  function show(n){
    if(shut)shut();style();
    buzz([20,70,20,70,50]);
    play(0,(t,out)=>{
      [130.81,196,261.63].forEach(f=>tone(out,f,t,2.6,.2,{at:.12}));
      hiss(out,t,1.1,'lowpass',200,1600,.3,.5);
      [523.25,659.25,783.99,1046.5,1318.51].forEach((f,i)=>bell(out,oct(f),t+.12+i*.13,1.7,.3));
      [523.25,783.99,1046.5].forEach(f=>bell(out,oct(f),t+.95,2.4,.2))});
    const calm=still(),from=document.activeElement,born=performance.now();
    const o=document.createElement('div');o.className='fx-ms';
    o.setAttribute('role','dialog');o.setAttribute('aria-modal','true');o.setAttribute('aria-labelledby','fx-h');o.setAttribute('aria-describedby','fx-t');
    let bat='';try{bat=window.Bat&&Bat.svg?Bat.svg('super',n)||'':''}catch(e){}
    o.innerHTML=`<div class="fx-bat" aria-hidden="true">${bat||FLAME}</div><div id="fx-h"><div class="fx-num">${n}</div><div class="fx-days">${days(n)} v rade</div></div><p class="fx-txt" id="fx-t">${MS[n]||MORE[Math.floor(n/100)%MORE.length]}</p><button type="button">Ideme ďalej</button>`;
    document.body.appendChild(o);
    const btn=o.querySelector('button');let timer;
    const key=e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}
      else if(e.key==='Tab'){e.preventDefault();btn.focus()}};
    const close=()=>{
      if(shut!==close)return;shut=null;clearTimeout(timer);document.removeEventListener('keydown',key,true);
      o.style.pointerEvents='none';o.removeAttribute('aria-modal');
      if(from&&from.isConnected&&from!==document.body)try{from.focus({preventScroll:true})}catch(e){}else btn.blur();
      if(calm||!o.animate){o.remove();return}
      o.animate([{opacity:1},{opacity:0}],{duration:260,fill:'forwards'});setTimeout(()=>o.remove(),270)};
    shut=close;timer=setTimeout(close,6000);
    document.addEventListener('keydown',key,true);
    // ťuknutie určené ešte predošlej obrazovke ju hneď nezavrie
    o.addEventListener('click',()=>{if(performance.now()-born>450)close()});
    btn.focus({preventScroll:true});
    if(calm)return;
    o.animate([{opacity:0},{opacity:1}],{duration:350});
    const [b,h,p]=o.children,pop='cubic-bezier(.2,1.5,.4,1)';
    b.animate([{transform:'translateY(-70px) scale(.5)',opacity:0},{transform:'none',opacity:1}],{duration:700,delay:100,easing:pop,fill:'backwards'});
    b.animate([{transform:'translateY(0)'},{transform:'translateY(-9px)'}],{duration:1100,delay:800,iterations:5,direction:'alternate',easing:'ease-in-out'});
    h.animate([{transform:'scale(.4)',opacity:0},{transform:'none',opacity:1}],{duration:600,delay:350,easing:pop,fill:'backwards'});
    [p,btn].forEach((e,k)=>e.animate([{transform:'translateY(14px)',opacity:0},{transform:'none',opacity:1}],{duration:500,delay:800+k*200,easing:'ease-out',fill:'backwards'}));
    // iskry stúpajú zdola za textom; patria dialógu, zmiznú s ním
    const W=innerWidth,H=innerHeight;
    for(let k=0,m=Math.max(0,Math.min(26,MAX-live));k<m;k++){
      const e=document.createElement('span'),x=W*(k+Math.random())/m,y=H*rnd(.2,.65),s=rnd(.5,1.5),w=rnd(-40,40);
      e.className='fx-p fx-dot';e.style.position='absolute';e.setAttribute('aria-hidden','true');o.insertBefore(e,o.firstChild);
      e.animate([{transform:at(x,H+10,`scale(${s})`),opacity:0},{transform:at(x+w*.5,H-(H-y)*.6,`scale(${s})`),opacity:.85,offset:.4},{transform:at(x+w,y,'scale(.2)'),opacity:0}],
        {duration:rnd(2200,3800),delay:200+rnd(0,1500),easing:'ease-out',fill:'both'}).onfinish=()=>e.remove()}
  }

  window.FX={task:safe(task),all:safe(all),streak:safe(streak),milestone:safe(milestone),isMilestone,
    get muted(){return muted},set hold(v){hold=!!v;if(hold){try{ac&&ac.state==='running'&&ac.suspend().catch(()=>{})}catch(e){}}else wake()},
    set muted(v){muted=!!v;try{localStorage.setItem(KEY,muted?'0':'1')}catch(e){}
      if(muted){try{ac&&ac.state==='running'&&ac.suspend().catch(()=>{})}catch(e){}}else wake()},
    get canLoud(){return !!navigator.audioSession},get loud(){return loud},
    set loud(v){loud=!!v;try{localStorage.setItem(LOUD,loud?'1':'0')}catch(e){}drop();session();wake()},
    get night(){return night},set night(v){night=!!v}};
})();
