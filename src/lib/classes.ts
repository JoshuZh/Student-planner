import type { CalEvent, ClassSlot, Course, Feed, State } from '../types';
import { addDays, dayKey, startOfDay, startOfWeek } from './date';

// Words that look like a course code when followed by a number ("ROOM 101", "WEEK 2026").
const NOT_CODES = new Set(['ROOM', 'HALL', 'LAB', 'WEEK', 'TERM', 'YEAR', 'UNIT', 'QUIZ', 'EXAM', 'PART', 'TASK', 'ZOOM', 'TEST', 'ISO', 'BLDG', 'CLASS',
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'SEPT', 'OCT', 'NOV', 'DEC']);

/** Find a course code such as COMP1511, MATH 201 or BIO-110A in some text. */
export function courseCode(text: string | undefined): string | undefined {
  for (const m of (text ?? '').matchAll(/(?<![A-Za-z0-9])([A-Z]{3,4})[ -]?(\d{3,4}[A-Z]?)(?![A-Za-z0-9])/g)) {
    if (!NOT_CODES.has(m[1])) return m[1] + m[2];
  }
  return undefined;
}

/** Same course if the names match, or if both contain the same code. */
export function findCourse(courses: Course[], name: string): Course | undefined {
  const lower = name.toLowerCase();
  const code = courseCode(name);
  return courses.find((c) => c.name.toLowerCase() === lower) ?? (code ? courses.find((c) => courseCode(c.name) === code) : undefined);
}

const KIND_RE = /\b(lecture|lec|tutorial|tute|tut|laborator(?:y|ies)|lab|seminar|sem|workshop|practical|prac|studio|recitation|class)\b/i;
const KIND_NAMES: Record<string, string> = { lec: 'Lecture', tute: 'Tutorial', tut: 'Tutorial', laboratory: 'Lab', laboratories: 'Lab', sem: 'Seminar', prac: 'Practical' };

export function classKind(title: string): string | undefined {
  const w = title.match(KIND_RE)?.[1].toLowerCase();
  return w && (KIND_NAMES[w] ?? w[0].toUpperCase() + w.slice(1));
}

/** Calendar items that belong on a timetable: timed, class-length, and tied to a course, a class word or a timetable link. */
export function isClassEvent(e: CalEvent, feeds: Feed[]): boolean {
  if (e.allDay || !e.end) return false;
  const mins = (Date.parse(e.end) - Date.parse(e.start)) / 60_000;
  if (mins < 20 || mins > 480) return false;
  return !!e.courseId || !!classKind(e.title) || feeds.find((f) => f.id === e.feedId)?.kind === 'timetable';
}

export const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0); };
export const toHHMM = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const parseDay = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };

/** Does a weekly class run on this date? */
export function runsOn(s: ClassSlot, d: Date): boolean {
  if (d.getDay() !== s.day) return false;
  const k = dayKey(d);
  if (s.from && k < s.from) return false;
  if (s.to && k > s.to) return false;
  if (s.from && s.weeks?.length) {
    const week = Math.round((startOfWeek(d, true).getTime() - startOfWeek(parseDay(s.from), true).getTime()) / (7 * 86_400_000)) + 1;
    return s.weeks.includes(week);
  }
  return true;
}

export function slotEvent(s: ClassSlot, d: Date, courses: Course[]): CalEvent {
  const at = (hhmm: string) => { const x = startOfDay(d); x.setMinutes(toMin(hhmm)); return x.toISOString(); };
  const course = courses.find((c) => c.id === s.courseId);
  return { id: `slot:${s.id}:${dayKey(d)}`, slotId: s.id, title: [course?.name, s.kind].filter(Boolean).join(' ') || 'Class', start: at(s.start), end: at(s.end), allDay: false, location: s.location, courseId: s.courseId };
}

/** Everything on one day: calendar events plus timetable classes, in time order. */
export function eventsOn(state: Pick<State, 'events' | 'classes' | 'courses'>, d: Date): CalEvent[] {
  const k = dayKey(d);
  return [
    ...state.events.filter((e) => dayKey(new Date(e.start)) === k),
    ...state.classes.filter((s) => runsOn(s, d)).map((s) => slotEvent(s, d, state.courses)),
  ].sort((a, b) => a.start.localeCompare(b.start));
}

/** Timetable items for one day. The same class arriving from two places is shown once. */
export function classesOn(state: Pick<State, 'events' | 'classes' | 'courses' | 'feeds'>, d: Date): CalEvent[] {
  const seen = new Set<string>();
  return eventsOn(state, d)
    .filter((e) => e.slotId || isClassEvent(e, state.feeds))
    .sort((a, b) => Number(!!b.slotId) - Number(!!a.slotId))
    .filter((e) => {
      const kind = classKind(e.title) ?? '';
      const key = `${e.courseId}|${kind}|${e.start}|${e.end}`;
      if (e.courseId && seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** First day from `from` onwards (up to a year) that has a class. */
export function nextClassDay(state: Pick<State, 'events' | 'classes' | 'courses' | 'feeds'>, from: Date): Date | undefined {
  for (let i = 0; i < 366; i++) { const d = addDays(startOfDay(from), i); if (classesOn(state, d).length) return d; }
  return undefined;
}

export interface Placed<T> { item: T; lane: number; lanes: number }

/** Put overlapping blocks side by side. Items are in minutes. */
export function layoutDay<T extends { startMin: number; endMin: number }>(items: T[]): Placed<T>[] {
  const out: Placed<T>[] = [];
  let group: Placed<T>[] = [];
  let laneEnds: number[] = [];
  const flush = () => { group.forEach((g) => { g.lanes = laneEnds.length; }); out.push(...group); group = []; laneEnds = []; };
  for (const item of [...items].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin)) {
    if (group.length && item.startMin >= Math.max(...laneEnds)) flush();
    let lane = laneEnds.findIndex((e) => e <= item.startMin);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = item.endMin;
    group.push({ item, lane, lanes: 1 });
  }
  flush();
  return out;
}
