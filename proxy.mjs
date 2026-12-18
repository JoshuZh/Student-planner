// Tiny calendar-feed proxy so the browser can read Canvas/Moodle/Outlook .ics links (they don't send CORS headers).
// Only returns responses that are actually iCalendar data, caps size, and refuses private hosts.
const MAX = 5 * 1024 * 1024;
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|169\.254\.|\[?::1\]?$|\[?f[cd])/i;

export async function handleIcs(req, res) {
  const u = new URL(req.url, 'http://x');
  const target = u.searchParams.get('url') || '';
  let url;
  try { url = new URL(target.replace(/^webcals?:\/\//i, 'https://')); } catch { return send(res, 400, 'Invalid URL'); }
  if (!/^https?:$/.test(url.protocol) || PRIVATE.test(url.hostname)) return send(res, 400, 'URL not allowed');
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'StudentPlanner/0.1', accept: 'text/calendar,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
    if (!r.ok) return send(res, 502, `Feed returned ${r.status}`);
    const text = await r.text();
    if (text.length > MAX) return send(res, 413, 'Feed too large');
    if (!text.trimStart().startsWith('BEGIN:VCALENDAR')) return send(res, 422, 'That link is not a calendar (.ics) feed');
    res.writeHead(200, { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-store' });
    res.end(text);
  } catch (e) {
    send(res, 502, `Could not fetch feed: ${e.message}`);
  }
}

function send(res, code, msg) {
  res.writeHead(code, { 'content-type': 'text/plain' });
  res.end(msg);
}
