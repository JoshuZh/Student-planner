import type { ImportMode } from '../types';

export interface IcsEvent {
  uid: string;
  title: string;
  start: Date;
  end?: Date;
  allDay: boolean;
  location?: string;
  description?: string;
  url?: string;
  categories?: string;
}

interface Prop { name: string; params: Record<string, string>; value: string }

const unescape = (s: string) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

function parseProp(line: string): Prop {
  // NAME;PARAM=a;PARAM2="b:c":value
  let i = 0, inQuote = false;
  for (; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQuote = !inQuote;
    else if (c === ':' && !inQuote) break;
  }
  const head = line.slice(0, i);
  const value = line.slice(i + 1);
  const [name, ...rest] = head.split(';');
  const params: Record<string, string> = {};
  for (const p of rest) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value };
}

/** Parse an iCal date. TZID times are treated as local wall-clock time. */
export function parseIcsDate(value: string, params: Record<string, string> = {}): { date: Date; allDay: boolean } {
  const v = value.trim();
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return { date: new Date(v), allDay: false };
  const [, y, mo, d, h, mi, s, z] = m;
  if (h === undefined || params.VALUE === 'DATE') return { date: new Date(+y, +mo - 1, +d), allDay: true };
  if (z) return { date: new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +(s ?? 0))), allDay: false };
  return { date: new Date(+y, +mo - 1, +d, +h, +mi, +(s ?? 0)), allDay: false };
}

const BYDAY: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

/** Expand a (DAILY|WEEKLY) RRULE between from..to. Other frequencies return just the first instance. */
export function expandRRule(ev: IcsEvent, rrule: string, exdates: number[], from: Date, to: Date): IcsEvent[] {
  const r: Record<string, string> = {};
  for (const part of rrule.split(';')) { const [k, v] = part.split('='); if (k && v) r[k.toUpperCase()] = v; }
  const freq = r.FREQ;
  const interval = Number(r.INTERVAL || 1);
  const count = r.COUNT ? Number(r.COUNT) : Infinity;
  const until = r.UNTIL ? parseIcsDate(r.UNTIL).date : undefined;
  const dur = ev.end ? ev.end.getTime() - ev.start.getTime() : 0;
  const out: IcsEvent[] = [];
  const push = (d: Date, n: number) => {
    if (exdates.includes(d.getTime())) return;
    if (d >= from && d <= to) out.push({ ...ev, uid: `${ev.uid}#${n}`, start: d, end: dur ? new Date(d.getTime() + dur) : undefined });
  };
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY') return ev.start >= from && ev.start <= to ? [ev] : [];
  const days = freq === 'WEEKLY' && r.BYDAY ? r.BYDAY.split(',').map((x) => BYDAY[x.slice(-2)]) : undefined;
  let n = 0;
  const base = ev.start;
  for (let i = 0; i < 2000 && n < count; i++) {
    let cands: Date[];
    if (freq === 'DAILY') cands = [new Date(base.getFullYear(), base.getMonth(), base.getDate() + i * interval, base.getHours(), base.getMinutes())];
    else if (freq === 'MONTHLY') cands = [new Date(base.getFullYear(), base.getMonth() + i * interval, base.getDate(), base.getHours(), base.getMinutes())];
    else {
      const weekStart = new Date(base.getFullYear(), base.getMonth(), base.getDate() - base.getDay() + i * 7 * interval, base.getHours(), base.getMinutes());
      cands = (days ?? [base.getDay()]).sort().map((wd) => new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + wd, base.getHours(), base.getMinutes()));
    }
    for (const c of cands) {
      if (c < base) continue;
      if (until && c > until) return out;
      if (n >= count) return out;
      n++;
      push(c, n);
    }
    if (cands[0] > to) break;
  }
  return out;
}

export function parseIcs(text: string, from = new Date(Date.now() - 60 * 86_400_000), to = new Date(Date.now() + 365 * 86_400_000)): IcsEvent[] {
  const lines = text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const out: IcsEvent[] = [];
  let cur: Prop[] | null = null;
  let depth = 0;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line === 'BEGIN:VEVENT') { cur = []; depth = 0; continue; }
    if (!cur) continue;
    if (line.startsWith('BEGIN:')) { depth++; continue; } // e.g. VALARM
    if (line.startsWith('END:') && depth > 0) { depth--; continue; }
    if (line === 'END:VEVENT') {
      const ev = build(cur, from, to);
      if (ev) out.push(...ev);
      cur = null;
      continue;
    }
    if (depth === 0 && line) cur.push(parseProp(line));
  }
  return out;
}

function build(props: Prop[], from: Date, to: Date): IcsEvent[] | null {
  const get = (n: string) => props.find((p) => p.name === n);
  const ds = get('DTSTART');
  if (!ds) return null;
  if (get('STATUS')?.value === 'CANCELLED') return null;
  const { date: start, allDay } = parseIcsDate(ds.value, ds.params);
  const de = get('DTEND');
  const ev: IcsEvent = {
    uid: get('UID')?.value ?? `${get('SUMMARY')?.value}-${ds.value}`,
    title: unescape(get('SUMMARY')?.value ?? '(untitled)'),
    start,
    end: de ? parseIcsDate(de.value, de.params).date : undefined,
    allDay,
    location: get('LOCATION') && unescape(get('LOCATION')!.value),
    description: get('DESCRIPTION') && unescape(get('DESCRIPTION')!.value),
    url: get('URL')?.value,
    categories: get('CATEGORIES') && unescape(get('CATEGORIES')!.value),
  };
  const rr = get('RRULE');
  if (!rr) return [ev];
  const ex = props.filter((p) => p.name === 'EXDATE').flatMap((p) => p.value.split(',').map((v) => parseIcsDate(v, p.params).date.getTime()));
  return expandRRule(ev, rr.value, ex, from, to);
}

const ASSIGNMENT_RE = /assignment|due|quiz|submission|submit|exam|test|essay|report|deadline|closes/i;

/** Should this event become a task? */
export function isAssignment(ev: IcsEvent, mode: ImportMode) {
  if (mode === 'all') return true;
  if (mode === 'none') return false;
  return ASSIGNMENT_RE.test(ev.uid) || ASSIGNMENT_RE.test(ev.title);
}

/** Guess the course name: Canvas puts "[COURSE]" in the summary, Moodle uses CATEGORIES. */
export function guessCourse(ev: IcsEvent): string | undefined {
  const m = ev.title.match(/\[([^\]]+)\]\s*$/);
  if (m) return m[1].trim();
  if (ev.categories) return ev.categories.split(',')[0].trim();
  return undefined;
}

export function cleanTitle(title: string) {
  return title.replace(/\s*\[[^\]]+\]\s*$/, '').replace(/\s+is due$/i, '').trim();
}

export function normaliseFeedUrl(url: string) {
  return url.trim().replace(/^webcals?:\/\//i, 'https://');
}
