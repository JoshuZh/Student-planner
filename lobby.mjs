// Study lobby: who is sitting in which room, and what they're doing. Everything lives in memory and is
// forgotten when people leave. Browsers listen on a server-sent event stream and POST what they do.
import { randomBytes } from 'node:crypto';

export const FRIEND_SEATS = 8;
export const OPEN_SEATS = 12;
const MAX_PEOPLE = 1000;
const CHARACTERS = ['cat', 'bear', 'rabbit', 'fox', 'frog', 'owl'];
const STATES = ['study', 'break', 'idle'];
const CHEERS = ['wave', 'keepgoing', 'nice', 'tea', 'invite'];
const CODE = /^[A-HJ-NP-Z2-9]{6}$/;
const MAX_LEFT = 4 * 3_600_000;

/** room name -> Map(member id -> member) */
const rooms = new Map();
/** secret key -> member, so only the person who joined can act as themselves */
const people = new Map();

const clean = (s, max) => [...String(s ?? '').replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, max).join('');
const isOpen = (room) => room.startsWith('open-');

function profile(m, p) {
  m.name = clean(p.name, 20) || 'Guest';
  m.character = CHARACTERS.includes(p.character) ? p.character : CHARACTERS[0];
  m.color = /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#2383e2';
}

/** What everyone in the room may see. Notes stay out of the open lobby, where people are strangers. */
const view = (m, now) => ({
  id: m.id, name: m.name, character: m.character, color: m.color, state: m.state,
  left: m.endsAt ? Math.max(0, m.endsAt - now) : 0, since: now - m.since,
  note: isOpen(m.room) ? '' : m.note,
});

function write(m, event, data) {
  // Drop a connection that has stopped reading instead of buffering for it forever.
  if (m.res.writableLength > 256 * 1024) return m.res.destroy();
  m.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function broadcast(room) {
  const members = rooms.get(room);
  if (!members) return;
  const now = Date.now();
  const list = [...members.values()].map((m) => view(m, now));
  for (const m of members.values()) write(m, 'room', { members: list });
}

/** The first open table with a free seat, so people end up together. */
function openRoom() {
  for (let i = 1; ; i++) if ((rooms.get(`open-${i}`)?.size ?? 0) < OPEN_SEATS) return `open-${i}`;
}

function join(req, res) {
  const q = new URL(req.url, 'http://x').searchParams;
  const asked = q.get('room') || '';
  if (asked !== 'open' && !CODE.test(asked)) return send(res, 400, { error: 'Not a room code' });
  const room = asked === 'open' ? openRoom() : asked;
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' });
  const members = rooms.get(room) ?? new Map();
  if (members.size >= (isOpen(room) ? OPEN_SEATS : FRIEND_SEATS) || people.size >= MAX_PEOPLE) {
    return res.end('event: full\ndata: {}\n\n');
  }
  const m = { id: randomBytes(6).toString('hex'), key: randomBytes(18).toString('base64url'), room, res, state: 'idle', endsAt: 0, note: '', since: Date.now(), tokens: 12, refilled: Date.now() };
  profile(m, Object.fromEntries(q));
  rooms.set(room, members);
  members.set(m.id, m);
  people.set(m.key, m);
  res.on('error', () => {});
  const beat = setInterval(() => res.write(': still here\n\n'), 20_000);
  res.on('close', () => {
    clearInterval(beat);
    people.delete(m.key);
    members.delete(m.id);
    if (members.size) broadcast(room); else rooms.delete(room);
  });
  write(m, 'hello', { id: m.id, key: m.key });
  broadcast(room);
}

/** Allows short bursts, then about two actions a second. */
function allowed(m) {
  const now = Date.now();
  m.tokens = Math.min(12, m.tokens + (now - m.refilled) / 500);
  m.refilled = now;
  if (m.tokens < 1) return false;
  m.tokens--;
  return true;
}

async function act(req, res) {
  let body = '';
  for await (const c of req) {
    body += c;
    if (body.length > 4096) return send(res, 413, { error: 'Too long' });
  }
  let p;
  try { p = JSON.parse(body); } catch { p = null; }
  if (!p || typeof p !== 'object') return send(res, 400, { error: 'Bad request' });
  const m = people.get(p.key);
  if (!m) return send(res, 410, { error: 'You are no longer in this room' });
  if (!allowed(m)) return send(res, 429, { error: 'Slow down a little' });

  if (p.type === 'status') {
    if (!STATES.includes(p.state)) return send(res, 400, { error: 'Bad status' });
    profile(m, p);
    if (p.state !== m.state) m.since = Date.now();
    m.state = p.state;
    m.endsAt = m.state === 'idle' ? 0 : Date.now() + Math.min(MAX_LEFT, Math.max(0, Number(p.left) || 0));
    m.note = clean(p.note, 60);
    broadcast(m.room);
  } else if (p.type === 'cheer') {
    if (!CHEERS.includes(p.kind)) return send(res, 400, { error: 'Bad cheer' });
    const members = rooms.get(m.room);
    if (p.to && !members.has(p.to)) return send(res, 404, { error: 'They just left' });
    for (const other of members.values()) write(other, 'cheer', { from: m.id, to: p.to || null, kind: p.kind });
  } else return send(res, 400, { error: 'Bad request' });
  send(res, 200, { ok: true });
}

/** Handle /api/lobby requests. Returns false when the URL is not ours. */
export function handleLobby(req, res) {
  const path = req.url.split('?')[0];
  if (path === '/api/lobby/stream' && req.method === 'GET') join(req, res);
  else if (path === '/api/lobby/act' && req.method === 'POST') act(req, res).catch(() => res.destroy());
  else if (path === '/api/lobby/open' && req.method === 'GET') {
    let here = 0;
    for (const [name, members] of rooms) if (isOpen(name)) here += members.size;
    send(res, 200, { here });
  } else return false;
  return true;
}

function send(res, code, data) {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}
