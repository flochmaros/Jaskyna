/* Séria: koľko dní v rade si niečo spravil. Deň sa ráta, keď je v ňom splnená aspoň
   jedna úloha alebo zápis v denníku (stačí nálada, zdravie alebo hlas). Jeden vynechaný deň za 7 dní sériu nezruší.
   Rovnaký výpočet používa aj worker/worker.js, preto tu nie je nič z DOM. */
(function(root){
  const p2=n=>String(n).padStart(2,'0');
  const ymd=t=>{const x=new Date(t);return x.getFullYear()+'-'+p2(x.getMonth()+1)+'-'+p2(x.getDate())};
  // kedy bola úloha splnená; staré úlohy nemajú da, tam sa berie termín alebo posledná zmena
  const doneAt=t=>!t.done?null:t.da||(t.due!=null&&t.due<=(t.u||Infinity)?t.due:t.u||null);
  const filled=e=>!!e&&!!(e.mood||e.zs||(Array.isArray(e.a)&&e.a.length)||['v','ok','z','b'].some(k=>String(e[k]||'').trim()));
  const prev=d=>{const a=d.split('-').map(Number);return new Date(Date.UTC(a[0],a[1]-1,a[2]-1)).toISOString().slice(0,10)};
  function days(S,f){f=f||ymd;const m=new Map();
    const get=d=>{let o=m.get(d);if(!o)m.set(d,o={n:0,j:false,mood:0});return o};
    (S.tasks||[]).forEach(t=>{const a=doneAt(t);if(a)get(f(a)).n++});
    (S.journal||[]).forEach(e=>{if(filled(e)){const o=get(e.d);o.j=true;o.mood=+e.mood||0}});
    return m}
  function run(has,from){let n=0,d=from,sinceMiss=99;const free=[];
    for(;;){
      if(has.has(d)){n++;sinceMiss++}
      else{if(sinceMiss<6||!has.has(prev(d)))break;free.push(d);sinceMiss=0}
      d=prev(d)}
    return {n,free}}
  // najdlhšia séria: stačí skúsiť dni, po ktorých séria nepokračuje; dni ako čísla, nech je to rýchle aj po rokoch
  function longest(has,today){const N=d=>Date.parse(d)/864e5,s=new Set();has.forEach((v,d)=>{if(d<=today)s.add(N(d))});let best=0;
    s.forEach(e=>{if(s.has(e+1))return;let n=0,miss=99,d=e;
      for(;;d--){if(s.has(d)){n++;miss++}else{if(miss<6||!s.has(d-1))break;miss=0}}
      if(n>best)best=n});
    return best}
  function info(S,f,now){f=f||ymd;const has=days(S,f),today=f(now||Date.now()),done=has.has(today);
    const r=run(has,done?today:prev(today));
    return {n:r.n,free:r.free,today:done,best:Math.max(r.n,longest(has,today))}}
  root.Seria={ymd,doneAt,filled,days,info,prev};
})(typeof self!=='undefined'?self:globalThis);
