// Local API for things a browser can't call directly: calendar feeds, Notion, UNSW class times and the study lobby.
import { handleLobby } from './lobby.mjs';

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

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX) throw new Error('Request too large');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

/** Pass an upstream answer through, keeping only what the app reads. */
async function relay(res, r) {
  const headers = { 'content-type': r.headers.get('content-type') || 'application/json', 'cache-control': 'no-store' };
  if (r.headers.get('retry-after')) headers['retry-after'] = r.headers.get('retry-after');
  const body = Buffer.from(await r.arrayBuffer());
  res.writeHead(r.status, headers);
  res.end(body);
}

// Notion: only the endpoints the sync uses, and only with the token the app sends along.
const NOTION_PATHS = /^\/v1\/(users\/me|search|databases(\/[\w-]+)?|data_sources\/[\w-]+(\/query)?|pages(\/[\w-]+(\/markdown)?)?)$/;

export async function handleNotion(req, res) {
  const u = new URL(req.url, 'http://x');
  const path = u.pathname.replace(/^\/api\/notion/, '');
  const token = req.headers['x-notion-token'];
  if (!token) return send(res, 401, 'Missing Notion token');
  if (!NOTION_PATHS.test(path) || !['GET', 'POST', 'PATCH'].includes(req.method)) return send(res, 404, 'Not supported');
  try {
    const body = req.method === 'GET' ? undefined : await readBody(req);
    const r = await fetch(`https://api.notion.com${path}${u.search}`, {
      method: req.method, body,
      headers: { authorization: `Bearer ${token}`, 'notion-version': '2026-03-11', 'content-type': 'application/json' },
      signal: AbortSignal.timeout(30000),
    });
    await relay(res, r);
  } catch (e) {
    send(res, 502, `Could not reach Notion: ${e.message}`);
  }
}

// UNSW class times, from the public DevSoc API behind Notangles.
const UNSW_QUERY = `query ($code: String!, $term: String!, $year: Int!) {
  courses(where: { course_code: { _eq: $code }, year: { _eq: $year } }) {
    course_code course_name
    classes(where: { term: { _eq: $term }, year: { _eq: $year }, activity: { _neq: "Course Enrolment" } }) {
      class_id activity status section offering_period
      times { day time weeks location }
    }
  }
}`;

export async function handleUnsw(req, res) {
  const q = new URL(req.url, 'http://x').searchParams;
  const code = q.get('code') || '', term = q.get('term') || '', year = Number(q.get('year'));
  if (!/^[A-Z]{4}\d{4}$/.test(code) || !/^[A-Z]\d$/.test(term) || !(year > 2000 && year < 2100)) return send(res, 400, 'Use a UNSW course code such as COMP1511');
  try {
    const r = await fetch('https://graphql.csesoc.app/v1/graphql', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: UNSW_QUERY, variables: { code, term, year } }), signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return send(res, 502, `UNSW class times returned ${r.status}`);
    const json = await r.json();
    if (json.errors) return send(res, 502, `UNSW class times: ${json.errors[0]?.message ?? 'error'}`);
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(json));
  } catch (e) {
    send(res, 502, `Could not reach UNSW class times: ${e.message}`);
  }
}

/** Handle any /api request. Returns false when the URL is not ours. */
export function handleApi(req, res) {
  const path = req.url.split('?')[0];
  if (path === '/api/ics') handleIcs(req, res);
  else if (path === '/api/unsw') handleUnsw(req, res);
  else if (path.startsWith('/api/notion/')) handleNotion(req, res);
  else return handleLobby(req, res);
  return true;
}

function send(res, code, msg) {
  res.writeHead(code, { 'content-type': 'text/plain' });
  res.end(msg);
}
