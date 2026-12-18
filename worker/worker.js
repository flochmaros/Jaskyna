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

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (req.method !== 'POST') return json({ ok: true, app: 'jaskyna' });

    let p;
    try { p = await req.json(); } catch (_) { return json({ ok: false, err: 'json' }, 400); }
    if (!env.KLUC || env.KLUC.length < 20 || p.k !== env.KLUC) return json({ ok: false, err: 'kluc' }, 403);

    try {
      if (p.a === 'ping') return json({ ok: true, cal: !!env.ICAL });

      if (p.a === 'pull') {
        const d = (await env.DATA.get('stav', 'json')) || { rev: 0, data: null };
        return json({ ok: true, rev: d.rev || 0, data: d.data || null });
      }

      if (p.a === 'push') {
        if (!p.data || typeof p.data !== 'object') return json({ ok: false, err: 'data' }, 400);
        const cur = (await env.DATA.get('stav', 'json')) || { rev: 0, data: null };
        // zapíš len keď appka videla najnovšiu verziu; inak jej pošli aktuálne dáta na spojenie
        if ((cur.rev || 0) !== p.base) return json({ ok: false, conflict: true, rev: cur.rev || 0, data: cur.data || null });
        const rev = (cur.rev || 0) + 1;
        await env.DATA.put('stav', JSON.stringify({ rev, at: Date.now(), data: p.data }));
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
