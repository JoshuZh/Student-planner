import type { ClassSlot, CourseOffer, OfferOption, State } from '../types';
import { dayKey } from './date';
import { courseCode, isClassEvent, parseDay, toHHMM, toMin } from './classes';
import { uid } from './util';

// Course and class times for UNSW, from the public DevSoc API that Notangles itself uses.
export const UNSW_TERMS = ['U1', 'T1', 'T2', 'T3'];
export const isUnswCode = (code: string | undefined): code is string => !!code && /^[A-Z]{4}\d{4}$/.test(code);

/** The term a student is most likely planning for: the current one, or the next if it is nearly over. */
export function guessTerm(now = new Date()): { term: string; year: number } {
  const m = now.getMonth(), y = now.getFullYear();
  if (m <= 3) return { term: 'T1', year: y };
  if (m <= 7) return { term: 'T2', year: y };
  if (m <= 10) return { term: 'T3', year: y };
  return { term: 'T1', year: y + 1 };
}

/** "1-5,7-10" to [1,2,3,4,5,7,8,9,10]. Anything unreadable means every week. */
export function parseWeeks(s: string): number[] {
  const out = new Set<number>();
  for (const part of (s ?? '').split(',')) {
    const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (m) for (let i = +m[1]; i <= Math.min(+(m[2] ?? m[1]), 60); i++) out.add(i);
  }
  return [...out].sort((a, b) => a - b);
}

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const pad = (t: string) => t.trim().padStart(5, '0');

interface RawCourse {
  course_code: string; course_name: string;
  classes: { class_id: string | number; activity: string; status: string; section: string; offering_period?: string; times: { day: string; time: string; weeks: string; location: string }[] }[];
}

export function parseOffer(raw: RawCourse, term: string, year: number): CourseOffer {
  const options: OfferOption[] = [];
  let from: string | undefined, to: string | undefined;
  for (const c of raw.classes) {
    const times: OfferOption['times'] = [];
    for (const t of c.times ?? []) {
      const day = DAYS.indexOf(t.day.trim().slice(0, 3).toLowerCase());
      const [start, end] = t.time.split('-');
      if (day < 0 || !/^\s*\d{1,2}:\d{2}\s*$/.test(start) || !/^\s*\d{1,2}:\d{2}\s*$/.test(end ?? '')) continue;
      const weeks = parseWeeks(t.weeks);
      const slot = { day, start: pad(start), end: pad(end), location: t.location?.trim() || undefined, weeks };
      // One class split between two lecturers arrives as two rows with different weeks.
      const same = times.find((x) => x.day === slot.day && x.start === slot.start && x.end === slot.end && x.location === slot.location);
      if (same) same.weeks = [...new Set([...same.weeks, ...weeks])].sort((a, b) => a - b);
      else times.push(slot);
    }
    if (!times.length) continue; // online or no set time
    options.push({ id: String(c.class_id), activity: c.activity, section: c.section, full: !/open/i.test(c.status), times });
    const m = c.offering_period?.match(/(\d+)\/(\d+)\/(\d{4})\s*-\s*(\d+)\/(\d+)\/(\d{4})/);
    if (m && !from) { from = dayKey(new Date(+m[3], +m[2] - 1, +m[1])); to = dayKey(new Date(+m[6], +m[5] - 1, +m[4])); }
  }
  return { code: raw.course_code, name: raw.course_name, term, year, from, to, options };
}

export async function fetchOffer(code: string, term: string, year: number): Promise<CourseOffer> {
  const res = await fetch(`/api/unsw?code=${encodeURIComponent(code)}&term=${term}&year=${year}`).catch(() => null);
  if (!res) throw new Error('Could not reach the course lookup');
  if (!res.ok) throw new Error((await res.text()).slice(0, 200) || `Course lookup returned ${res.status}`);
  const body = await res.json().catch(() => null) as { data?: { courses?: RawCourse[] } } | null;
  const raw = body?.data?.courses?.[0];
  if (!raw) throw new Error(`${code} was not found for ${year}`);
  const offer = parseOffer(raw, term, year);
  if (!offer.options.length) throw new Error(`${code} has no scheduled classes in ${term} ${year}`);
  return offer;
}

type Busy = Pick<ClassSlot, 'day' | 'start' | 'end'>;
export const overlaps = (a: Busy, b: Busy) => a.day === b.day && toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end);

/** Pick one option per activity with the fewest clashes, preferring classes that still have places. */
export function autoPick(offers: CourseOffer[], busy: Busy[]): Map<CourseOffer, OfferOption[]> {
  const groups = offers.flatMap((offer) => [...new Set(offer.options.map((o) => o.activity))].map((a) => ({ offer, options: distinctOptions(offer.options.filter((o) => o.activity === a)) })));
  groups.sort((a, b) => a.options.length - b.options.length); // least choice first
  let best: OfferOption[] = [], bestCost = Infinity, steps = 0;
  const search = (i: number, chosen: OfferOption[], cost: number) => {
    if (cost >= bestCost || (steps++ > 20_000 && best.length)) return;
    if (i === groups.length) { best = chosen; bestCost = cost; return; }
    const taken: Busy[] = [...busy, ...chosen.flatMap((o) => o.times)];
    groups[i].options
      .map((o) => ({ o, c: 100 * o.times.filter((t) => taken.some((b) => overlaps(t, b))).length + (o.full ? 1 : 0) }))
      .sort((a, b) => a.c - b.c)
      .forEach(({ o, c }) => search(i + 1, [...chosen, o], cost + c));
  };
  search(0, [], 0);
  const out = new Map<CourseOffer, OfferOption[]>(offers.map((o) => [o, []]));
  best.forEach((o, i) => out.get(groups[i].offer)!.push(o));
  return out;
}

const signature = (o: OfferOption) => o.times.map((t) => `${t.day}${t.start}${t.end}`).sort().join('|');

/** Many classes run at the same time; keep one per time, an open one when possible. */
export function distinctOptions(options: OfferOption[]): OfferOption[] {
  const by = new Map<string, OfferOption>();
  for (const o of options) { const k = signature(o); const cur = by.get(k); if (!cur || (cur.full && !o.full)) by.set(k, o); }
  return [...by.values()];
}

export function slotsFor(courseId: string, offer: CourseOffer, o: OfferOption): ClassSlot[] {
  return o.times.map((t) => ({ id: uid(), courseId, kind: o.activity, day: t.day, start: t.start, end: t.end, location: t.location, from: offer.from, to: offer.to, weeks: t.weeks, option: { activity: o.activity, id: o.id } }));
}

/** Add offers to the timetable, replacing what an earlier lookup put there. Pure, so it is unit-tested. */
export function applyOffers(s: State, found: { courseId: string; offer: CourseOffer }[]): State {
  const ids = new Set(found.map((f) => f.courseId));
  const keep = s.classes.filter((c) => !(c.option && ids.has(c.courseId ?? '')));
  // Classes from connected calendars during the term count as busy times too.
  const from = found.map((f) => f.offer.from ?? '').sort()[0], to = found.map((f) => f.offer.to ?? '9').sort().at(-1)!;
  const fixed = new Map<string, Busy>();
  for (const e of s.events) {
    const a = new Date(e.start), k = dayKey(a);
    if (k < from || k > to || !isClassEvent(e, s.feeds)) continue;
    const at = (d: Date) => toHHMM(d.getHours() * 60 + d.getMinutes());
    const b = { day: a.getDay(), start: at(a), end: at(new Date(e.end!)) };
    fixed.set(`${b.day}${b.start}${b.end}`, b);
  }
  const picks = autoPick(found.map((f) => f.offer), [...keep, ...fixed.values()]);
  return {
    ...s,
    classes: [...keep, ...found.flatMap((f) => (picks.get(f.offer) ?? []).flatMap((o) => slotsFor(f.courseId, f.offer, o)))],
    offers: { ...s.offers, ...Object.fromEntries(found.map((f) => [f.courseId, f.offer])) },
  };
}

/** Move one activity of a course to a different class. */
export function chooseOption(s: State, courseId: string, o: OfferOption): State {
  const offer = s.offers[courseId];
  if (!offer) return s;
  return { ...s, classes: [...s.classes.filter((c) => !(c.courseId === courseId && c.option?.activity === o.activity)), ...slotsFor(courseId, offer, o)] };
}

/** Courses with a UNSW code that have nothing on the timetable for this term yet, from a lookup, by hand or from a calendar. */
export function coursesToFill(s: State, term: string, year: number) {
  return s.courses.filter((c) => {
    if (c.archived || !isUnswCode(courseCode(c.name))) return false;
    if (s.events.filter((e) => e.courseId === c.id && isClassEvent(e, s.feeds)).length >= 3) return false;
    const o = s.offers[c.id];
    return !(o && o.term === term && o.year === year) && !s.classes.some((k) => k.courseId === c.id && !k.option);
  });
}

export const termLabel = (o: Pick<CourseOffer, 'term' | 'year' | 'from'>) => `${o.term} ${o.year}${o.from ? `, from ${parseDay(o.from).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : ''}`;
