// Jaskyňa – malý server na Cloudflare Workers.
// Drží dáta appky v KV (väzba DATA) a sprostredkuje Google Kalendár z tajnej iCal adresy.
// Nastavenie vo Workeri (Settings → Variables and Secrets / Bindings):
//   KLUC  – tajný kľúč, ktorý appka posiela s každou požiadavkou (Secret)
//   ICAL  – tajná adresa Google Kalendára vo formáte iCal (Secret)
//   DATA  – KV namespace
// Kľúč ani adresu nikdy nedávaj do GitHubu.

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

export default {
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

      if (p.a === 'ics') {
        if (!env.ICAL) return json({ ok: true, ics: '' });
        const r = await fetch(env.ICAL, { cf: { cacheTtl: 120 } });
        if (!r.ok) return json({ ok: false, err: 'kalendar ' + r.status }, 502);
        return json({ ok: true, ics: await r.text() });
      }
    } catch (e) {
      return json({ ok: false, err: String(e && e.message || e) }, 500);
    }
    return json({ ok: false, err: 'akcia' }, 400);
  },
};
