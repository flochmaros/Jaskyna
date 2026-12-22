// Jaskyňa – malý server na Cloudflare Workers.
// Drží dáta appky v KV (väzba DATA) a sprostredkuje Google Kalendár z tajnej iCal adresy.
// Nastavenie vo Workeri (Settings → Variables and Secrets / Bindings):
//   KLUC  – tajný kľúč, ktorý appka posiela s každou požiadavkou (Secret)
//   ICAL  – tajná adresa Google Kalendára vo formáte iCal (Secret)
//   DATA  – KV namespace
// Kľúč ani adresu nikdy nedávaj do GitHubu.
// Upozornenia: Settings → Triggers → Cron Triggers, výraz */5 * * * *
// Do editora sa vkladá ako jeden riadok: iba celoriadkové komentáre, žiadne template literals,
// každý príkaz s bodkočiarkou, v kóde iba ASCII.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Max-Age': '86400',
};
const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

// porovnanie v konštantnom čase, aby sa kľúč nedal hádať podľa rýchlosti odpovede
const same = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
};

// ---------- upozornenia (Web Push) ----------
const APP = 'https://flochmaros.github.io/Jaskyna/';
const C = crypto.subtle;
const DSA = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' };
const EC = { name: 'ECDH', namedCurve: 'P-256' };
const te = s => new TextEncoder().encode(s);
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const cat = (...a) => new Uint8Array(a.flatMap(x => [...new Uint8Array(x)]));
const imp = (f, k, alg, use) => C.importKey(f, k, alg, false, use ? [use] : []);

// VAPID kľúč vzniká iba pri 'pkey'; KV môže chvíľu vracať staré "nič" a iná akcia by ho prepísala
let vk;
const vapid = async (env, make) => {
  vk = vk || await env.DATA.get('vapid', 'json');
  if (!vk && make) {
    const k = await C.generateKey(DSA, true, ['sign', 'verify']);
    const v = { pub: b64(await C.exportKey('raw', k.publicKey)), jwk: await C.exportKey('jwk', k.privateKey) };
    await env.DATA.put('vapid', JSON.stringify(v));
    vk = v;
  }
  if (!vk) throw Error('vapid');
  return vk;
};

// RFC 8291 + 8188, jeden záznam; salt a pár kľúčov sa dajú podstrčiť iba v teste
const hkdf = async (salt, ikm, info, n) => C.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await imp('raw', ikm, 'HKDF', 'deriveBits'), n * 8);
const encrypt = async (sub, data, salt, pair) => {
  salt = salt || crypto.getRandomValues(new Uint8Array(16));
  pair = pair || await C.generateKey(EC, true, ['deriveBits']);
  const ua = un64(sub.p), as = await C.exportKey('raw', pair.publicKey);
  const z = await C.deriveBits({ name: 'ECDH', public: await imp('raw', ua, EC) }, pair.privateKey, 256);
  const ikm = await hkdf(un64(sub.a), z, cat(te('WebPush: info\0'), ua, as), 32);
  const key = await imp('raw', await hkdf(salt, ikm, te('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', 'encrypt');
  const iv = await hkdf(salt, ikm, te('Content-Encoding: nonce\0'), 12);
  return cat(salt, [0, 0, 16, 0, 65], as, await C.encrypt({ name: 'AES-GCM', iv }, key, cat(te(data), [2])));
};

// vráti HTTP stav push služby, 0 pri chybe
const send = async (env, sub, msg, ttl) => {
  try {
    const v = await vapid(env), enc = o => b64(te(JSON.stringify(o)));
    const t = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc({ aud: new URL(sub.e).origin, exp: Math.floor(Date.now() / 1e3) + 43200, sub: APP });
    const sig = await C.sign(DSA, await imp('jwk', v.jwk, DSA, 'sign'), te(t));
    const r = await fetch(sub.e, { method: 'POST', redirect: 'manual', body: await encrypt(sub, JSON.stringify(msg)), headers: {
      authorization: 'vapid t=' + t + '.' + b64(sig) + ', k=' + v.pub, ttl: '' + ttl, urgency: ttl < 1e3 ? 'high' : 'normal', 'content-encoding': 'aes128gcm' } });
    return r.status;
  } catch (_) { return 0; }
};

const HOST = /^(([\w-]+\.)*push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([\w-]+\.)+notify\.windows\.com)$/;
const cleanSub = q => {
  try {
    const u = new URL(q.endpoint), p = un64(q.keys.p256dh), a = un64(q.keys.auth);
    return u.protocol === 'https:' && !u.port && !u.username && HOST.test(u.hostname) && u.href.length < 2e3 &&
      p.length === 65 && p[0] === 4 && a.length === 16 && { e: u.href, p: b64(p), a: b64(a) };
  } catch (_) { return false; }
};
const cleanPrefs = (q, o) => {
  const r = {};
  for (const k of ['rano', 'uloha', 'zachrana', 'nedela', 'zdravie']) r[k] = typeof q[k] === 'boolean' ? q[k] : o[k] !== false;
  r.ranoCas = /^(0[7-9]|1[01]):[0-5]\d$/.test(q.ranoCas) ? q.ranoCas : o.ranoCas || '07:00';
  return r;
};

// čas v Bratislave; posun sa mení o 01:00 UTC, preto stačí jeden výpočet na deň
const FMT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Bratislava', hour: '2-digit', hourCycle: 'h23' });
const OFF = {};
const loc = t => {
  const b = Math.floor((t - 36e5) / 864e5);
  OFF[b] = OFF[b] || (parseInt(FMT.format(t)) - new Date(t).getUTCHours() + 24) % 24;
  return new Date(t + OFF[b] * 36e5).toISOString();
};
const day = t => t > 0 && t < 4e12 ? loc(+t).slice(0, 10) : '';
const mins = s => s.slice(0, 2) * 60 + +s.slice(3, 5);
const clock = t => mins(loc(t).slice(11));
const back = (d, n) => new Date(Date.parse(d) - n * 864e5).toISOString().slice(0, 10);

// rovnaké pravidlá ako seria.js; risk = dnešné vynechanie by sériu skrátilo
const streak = (has, today) => {
  let n = 0, miss = 99, d = back(today, 1), free = '';
  for (;; d = back(d, 1)) {
    if (has.has(d)) { n++; miss++; }
    else { if (miss < 6 || !has.has(back(d, 1))) break; free = free || d; miss = 0; }
  }
  return [n, +(free > back(today, 7))];
};

// Možný nábeh na chorobu v deň d: pokojový tep nad zvykom a k nemu ďalšia odchýlka, alebo zápis „lezie na mňa“ a jedna odchýlka.
// Rovnaké pravidlo má Zdravie.nabeh v appke a jaskyna.py, meň ich naraz. G = {deň: hodnoty z hodiniek}
const med = a => { const b = a.slice().sort((x, y) => x - y), i = b.length >> 1; return b.length % 2 ? b[i] : (b[i - 1] + b[i]) / 2; };
const nabeh = (G, J, d) => {
  const e = J.find(q => q.d === d) || {}, now = G[d] || {};
  if (e.zs === 3) return false;
  const off = (k, f) => {
    const v = [];
    for (let i = 1; i < 29; i++) { const q = (G[back(d, i)] || {})[k]; if (q) v.push(q); }
    if (!now[k] || v.length < 7) return [0, 0];
    const m = med(v), a = now[k] - m;
    return [a, a / Math.max(med(v.map(q => Math.abs(q - m))) * 1.4826, f)];
  };
  const t = off('tep', 1.5), s = off('stres', 4);
  const tep = t[0] >= 4 && t[1] >= 2, n = +(s[0] >= 10 && s[1] >= 1.5) + (off('bbMax', 1)[0] <= -20) + (off('spanok', 1)[0] <= -90);
  return (tep && n > 0) || (e.zs === 2 && (tep || n > 0));
};

// Čo poslať práve teraz. Čistá funkcia: {s: nový stav, c: treba zapísať, k: typ správy, x: premenné}.
// stav: z zapnuté, d deň, g dnes poslané typy, u dnes pripomenuté úlohy, l posledná všeobecná,
// b deň posledného upozornenia na zdravie, h videné hodnotenia, p čaká na odozvu, w váhy, r nedávne
const plan = (now, data, st, pf, G) => {
  const s = structuredClone(st), d = day(now), m = clock(now), out = { s }, ob = a => (a || []).filter(t => t && t.id);
  const T = ob(data.tasks), J = ob(data.journal).filter(e => e.mood || (Array.isArray(e.a) && e.a.length) || e.zs || ['v', 'ok', 'z', 'b'].some(k => String(e[k] || '').trim()));
  const p = s.p, hit = a => a > p.at && a <= p.at + 72e5;
  if (p && (T.some(t => t.done && hit(t.da)) || J.some(e => hit(e.u)))) {
    const w = s.w = s.w || {};
    w[p.k] = Math.min(3, (w[p.k] || 1) + 0.15);
    delete s.p;
    out.c = 1;
  }
  if (s.d !== d) { s.d = d; s.g = []; s.u = []; }
  const H = ['r-2', 'rm-2'].map(q => ob(data.notes).map(e => '' + e.id).filter(i => i.startsWith(q)).sort().pop() || '');
  if (!s.h || (!pf.nedela && '' + s.h !== '' + H)) { s.h = H; out.c = 1; }
  const tm = t => /^\d\d:\d\d$/.test(t.time) ? t.time : '99:99';
  const D = T.filter(t => !t.done && Math.abs(t.due - now) < 2e8 && day(t.due) === d).sort((a, b) => mins(tm(a)) - mins(tm(b)) || !!b.hi - !!a.hi);
  const cut = t => { const a = [...String(t.t).trim()]; return a.length > 40 ? a.slice(0, 39).join('') + '\u2026' : a.join(''); };
  const x = out.x = { n: D.length, uloha: D[0] ? cut(D[0]) : '', seria: 0, riziko: 0 };

  const id = t => t.id + '@' + t.time, left = t => mins(tm(t)) - m;
  const U = D.filter(t => !t.cal && !t.gc && left(t) > 0 && left(t) < 18 && !s.u.includes(id(t)));
  if (pf.uloha && m >= 360 && m < 1320 && U[0]) {
    s.u.push(...U.map(id));
    x.uloha = cut(U[0]) + (U[1] ? ' (+' + (U.length - 1) + ')' : '');
    x.cas = U[0].time;
    x.min = left(U[0]);
    out.k = 'uloha';
    return out;
  }

  // najviac raz za tri dni, aby sa pri dlhšej chorobe neopakovalo
  if (pf.zdravie && G && m >= 420 && m < 1260 && !(s.b > back(d, 3)) && nabeh(G, J, d)) {
    s.b = d;
    s.l = now;
    x.id = 'rd-' + d;
    out.k = 'zdravie';
    return out;
  }

  if (m < 420 || m >= 1260 || s.g.length > 1 || now - (s.l || 0) < 24e5) return out;
  const has = new Set(J.map(e => e.d));
  for (const t of T) if (t.done) has.add(day(t.da || (t.due != null && t.due <= (t.u || 9e12) ? t.due : t.u)));
  const gap = Math.round((Date.parse(d) - Date.parse([...has, day(s.z)].filter(e => e <= d).sort().pop())) / 864e5);
  const A = T.filter(t => t.done && t.da > now - 1814e6 && t.da <= now).map(t => clock(t.da)).sort((a, b) => a - b);
  const eve = A.length < 5 ? 1170 : Math.max(1020, Math.min(1200, A[A.length >> 1]));
  const win = (a, k) => m >= a && m < a + 60 && !s.g.includes(k);
  const save = pf.zachrana && !has.has(d), fresh = H.find((h, i) => h > s.h[i]);
  const wk = new Date(d).getUTCDay() % 6 === 0;
  x.dni = gap;
  x.vikend = +wk;
  let k;
  if (save && (gap === 3 || gap === 7)) k = win(eve, 'navrat') && 'navrat';
  else if (pf.rano && gap < 8 && D[0] && win(Math.max(wk ? 540 : 0, mins(pf.ranoCas)), 'rano')) k = 'rano';
  else if (fresh) { k = 'nedela'; s.h = H; x.id = fresh; x.mesiac = +(fresh[1] === 'm'); }
  else if (save && gap < 7) {
    [x.seria, x.riziko] = streak(has, d);
    k = win(eve, 'zachrana') ? 'zachrana' : x.seria > 6 && win(1245, 'posledna') && 'posledna';
  }
  if (k) { s.g.push(k); s.l = now; out.k = k === 'zachrana' && x.seria > 2 ? 'seria' : k; }
  return out;
};

// vety sú v spravy.json; pevná záloha platí, keď sa nedajú stiahnuť alebo žiadna nevyhovuje
const write = async (k, x, s) => {
  let V = {};
  try { V = await (await fetch(APP + 'spravy.json', { cf: { cacheTtl: 3600 } })).json() || {}; } catch (_) { V = {}; }
  const ok = (v, n) => typeof v === 'string' && v && v.length <= n;
  const r = s.r = s.r || {}, rec = r[k] = r[k] || [], w = s.w || {}, y = { ...x };
  const L = (Array.isArray(V[k]) ? V[k] : []).map((v, i) => ({ ...v, i, w: (w[k + i] || 1) * (rec.includes(i) ? rec.indexOf(i) / 20 : 1) }))
    .filter(v => ok(v.t, 40) && ok(v.b, 110) && Object.entries(v.c || {}).every(([q, a]) => x[q] >= a[0] && x[q] <= a[1]));
  let q = Math.random() * L.reduce((a, v) => a + v.w, 0);
  const c = L.find(v => (q -= v.w) < 0) || L[0] || { t: 'U\u0161iak', b: k === 'uloha' ? '{cas} {uloha}' : k === 'nedela' ? 'Hodnotenie je hotov\u00e9.' : k === 'zdravie' ? 'Hodinky hl\u00e1sia nie\u010do nezvy\u010dajn\u00e9. Pozri si Zdravie.' : 'Sta\u010d\u00ed jedna mal\u00e1 vec.' };
  if (c.i >= 0) { r[k] = [c.i, ...rec.filter(i => i !== c.i)].slice(0, 6); s.p = { k: k + c.i, at: Date.now() }; }
  for (const [q, a] of Object.entries(V.tvary || {})) { const n = x[a[0]]; y[q] = a[n === 1 ? 1 : n > 1 && n < 5 ? 2 : 3]; }
  const fill = t => t.replace(/\{(\w+)\}/g, (_, q) => y[q] ?? '');
  return { title: fill(c.t), body: fill(c.b), url: x.id ? './#poznamka=' + x.id : './', tag: k + (s.d || '') + (x.cas || ''), badge: x.n };
};

const load = async env => {
  const n = await env.DATA.get('ntf', 'json') || {};
  return { subs: n.subs || [], prefs: cleanPrefs({}, n.prefs || {}), s: n.s || {} };
};
const store = (env, n) => env.DATA.put('ntf', JSON.stringify(n));
// pošle správu a vymaže zariadenia, ktoré už neexistujú
const blast = async (env, n, subs, msg, ttl) => {
  const R = await Promise.all(subs.map(q => send(env, q, msg, ttl)));
  const dead = subs.filter((_, i) => R[i] === 404 || R[i] === 410).map(q => q.e), live = n.subs.filter(q => !dead.includes(q.e));
  if (live.length < n.subs.length) { n.subs = live; await store(env, n); }
  return R[0];
};
const tick = async env => {
  const now = Date.now(), m = clock(now);
  if (m < 360 || m >= 1320) return;
  const n = await load(env), st = n.subs[0] && await env.DATA.get('stav', 'json');
  if (!st || !st.data) return;
  const g = n.prefs.zdravie && await env.DATA.get('garmin', 'json');
  const { s, c, k, x } = plan(now, st.data, n.s, n.prefs, g && g.dni);
  n.s = s;
  const msg = k && await write(k, x, s);
  // najprv zapíš, potom pošli: radšej nech správa raz chýba, než aby chodila dookola
  if (k || c) await store(env, n);
  if (k) await blast(env, n, n.subs, msg, k === 'uloha' ? 900 : k === 'nedela' || k === 'zdravie' ? 86400 : 7200);
};

// ---------- Garmin ----------
// dych = priemerne nocne dychanie v desatinach dychu za minutu, hlboky/lahky/rem/bdenie = fazy spanku v minutach
// denne sucty z hodiniek, posiela ich domaci ThinkPad; chybajuce pole = nenamerane, nikdy nie nula
const GMAX = { spanok: 1440, kroky: 2e5, tep: 250, stres: 100, bbMax: 100, bbMin: 100, hlboky: 1440, lahky: 1440, rem: 1440, bdenie: 1440, dych: 600 };
const cleanDay = q => {
  const r = {};
  if (!q || typeof q !== 'object') return r;
  for (const k in GMAX) if (Number.isInteger(q[k]) && q[k] > 0 && q[k] <= GMAX[k]) r[k] = q[k];
  if (Array.isArray(q.tr)) r.tr = q.tr.filter(t => t && /^\d\d:\d\d$/.test(t.c) && /^[a-z0-9_]{1,40}$/.test(t.typ) && Number.isFinite(t.min) && t.min >= 0 && t.min < 6e3)
    .slice(0, 20).map(t => ({ c: t.c, typ: t.typ, min: Math.round(t.min), ...(t.km > 0 && t.km < 2e3 ? { km: Math.round(t.km * 100) / 100 } : {}) }));
  return r;
};

export default {
  async scheduled(ev, env) { await tick(env); },
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (req.method !== 'POST') return json({ ok: true, app: 'jaskyna' });

    let p;
    try { p = await req.json(); } catch (_) { return json({ ok: false, err: 'json' }, 400); }
    if (!p || typeof p !== 'object') return json({ ok: false, err: 'json' }, 400);
    if (!env.KLUC || env.KLUC.length < 20 || !same(p.k, env.KLUC)) return json({ ok: false, err: 'kluc' }, 403);

    try {
      if (p.a === 'ping') return json({ ok: true, cal: !!env.ICAL });

      if (p.a === 'pull') {
        const d = (await env.DATA.get('stav', 'json')) || { rev: 0, data: null };
        return json({ ok: true, rev: d.rev || 0, data: d.data || null });
      }

      if (p.a === 'push') {
        const d = p.data;
        if (!d || typeof d !== 'object' || ['tasks', 'notes', 'journal'].some(k => !Array.isArray(d[k]) || d[k].length > 20000))
          return json({ ok: false, err: 'data' }, 400);
        const raw = JSON.stringify(d);
        if (raw.length > 5e6) return json({ ok: false, err: 'velke' }, 413);
        const cur = (await env.DATA.get('stav', 'json')) || { rev: 0, data: null };
        // zapíš len keď appka videla najnovšiu verziu; inak jej pošli aktuálne dáta na spojenie
        if ((cur.rev || 0) !== p.base) return json({ ok: false, conflict: true, rev: cur.rev || 0, data: cur.data || null });
        if (cur.data && JSON.stringify(cur.data) === raw) return json({ ok: true, rev: cur.rev });
        // najviac raz za hodinu odlož predošlý stav do 'stav_prev', aby sa dal obnoviť
        let bk = cur.bk || 0;
        if (cur.data && Date.now() - bk > 36e5) { await env.DATA.put('stav_prev', JSON.stringify(cur)); bk = Date.now(); }
        const rev = (cur.rev || 0) + 1;
        await env.DATA.put('stav', JSON.stringify({ rev, at: Date.now(), bk, data: d }));
        return json({ ok: true, rev });
      }

      // hlasove zaznamy: kazdy pod vlastnym klucom 'au:' + id, mimo 'stav'; appka nahrava kazdy iba raz
      if (p.a === 'aput' || p.a === 'aget' || p.a === 'adel') {
        const id = p.id;
        if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(id)) return json({ ok: false, err: 'id' }, 400);
        if (p.a === 'adel') { await env.DATA.delete('au:' + id); return json({ ok: true }); }
        if (p.a === 'aget') {
          const v = await env.DATA.get('au:' + id, 'json');
          return v ? json({ ok: true, mime: v.m, audio: v.d }) : json({ ok: false, err: 'nie' }, 404);
        }
        if (typeof p.audio !== 'string' || p.audio.length > 5.6e6 || !/^[A-Za-z0-9+\/]+={0,2}$/.test(p.audio)) return json({ ok: false, err: 'velke' }, 413);
        if (!/^audio\/(mp4|webm|ogg|aac|mpeg)$/.test(p.mime)) return json({ ok: false, err: 'mime' }, 400);
        await env.DATA.put('au:' + id, JSON.stringify({ m: p.mime, d: p.audio }));
        return json({ ok: true });
      }

      // Garmin: vlastny kluc 'garmin', mimo 'stav'; opakovany beh prepise tie iste dni, nic nezdvoji
      if (p.a === 'gput') {
        const E = Object.entries(p.dni && typeof p.dni === 'object' ? p.dni : {});
        if (!E.length || E.length > 400 || E.some(([d]) => !/^20\d\d-[01]\d-[0-3]\d$/.test(d))) return json({ ok: false, err: 'data' }, 400);
        const dni = ((await env.DATA.get('garmin', 'json')) || {}).dni || {};
        for (const [d, q] of E) {
          const v = { ...dni[d], ...cleanDay(q) };
          if (Object.keys(v).length) dni[d] = v;
        }
        await env.DATA.put('garmin', JSON.stringify({ at: Date.now(), dni }));
        return json({ ok: true, n: Object.keys(dni).length });
      }
      if (p.a === 'gget') {
        const g = (await env.DATA.get('garmin', 'json')) || { at: 0, dni: {} };
        return json(g.at && g.at === p.at ? { ok: true, same: true } : { ok: true, at: g.at, dni: g.dni });
      }

      if (p.a === 'ics') {
        if (!env.ICAL) return json({ ok: true, ics: '' });
        const r = await fetch(env.ICAL, { cf: { cacheTtl: 120 } });
        if (!r.ok) return json({ ok: false, err: 'kalendar ' + r.status }, 502);
        return json({ ok: true, ics: await r.text() });
      }

      if (p.a === 'pkey') return json({ ok: true, key: (await vapid(env, true)).pub });

      if (['sub', 'unsub', 'prefs', 'ntest'].includes(p.a)) {
        const n = await load(env), was = JSON.stringify(n), q = cleanSub(p.sub), e = q ? q.e : p.endpoint;
        const i = n.subs.findIndex(o => o.e === e);
        if (p.a === 'ntest') {
          if (!q && i < 0) return json({ ok: false, err: 'sub' }, 404);
          const status = await blast(env, n, [q || n.subs[i]], await write('test', {}, {}), 900);
          return json({ ok: status > 199 && status < 300, status });
        }
        if (p.a === 'sub') {
          if (!q) return json({ ok: false, err: 'sub' }, 400);
          // prvé zariadenie po prestávke: staré hodnotenia neposielaj a neaktivitu rátaj odteraz
          if (!n.subs[0]) { delete n.s.h; n.s.z = Date.now(); }
          if (i < 0) n.subs = [...n.subs, q].slice(-8);
          else n.subs[i] = q;
        }
        if (p.a === 'unsub' && i >= 0) n.subs.splice(i, 1);
        n.prefs = cleanPrefs(p.prefs || {}, n.prefs);
        if (JSON.stringify(n) !== was) await store(env, n);
        return json({ ok: true, prefs: n.prefs, n: n.subs.length });
      }
    } catch (e) {
      return json({ ok: false, err: String(e && e.message || e) }, 500);
    }
    return json({ ok: false, err: 'akcia' }, 400);
  },
};
