import { MONTHS, WEEKDAYS, addDays, startOfDay } from './date';
import type { Priority } from '../types';

export interface Parsed {
  title: string;
  due?: Date;
  allDay?: boolean;
  course?: string;
  priority: Priority;
}

const WD = '(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|rsday|urday)?';
const MON = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*';
const TIME = '(?:at\\s+)?(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?';

/**
 * Parse Todoist-style quick add text:
 *   "Essay draft due fri 5pm #HIST101 !1"
 * Supports today/tonight/tomorrow, weekdays (optionally "next"), "in N days/weeks",
 * "20 dec", "dec 20", ISO dates, times (5pm, 17:30, at 9), #course and !1-!4.
 */
export function parseQuickAdd(input: string, now = new Date()): Parsed {
  let text = ` ${input.trim()} `;
  let priority: Priority = 4;
  let course: string | undefined;
  let day: Date | undefined;
  let hour: number | undefined;
  let minute = 0;

  const take = (re: RegExp, fn: (m: RegExpMatchArray) => boolean | void) => {
    const m = text.match(re);
    if (m && fn(m) !== false) text = text.replace(m[0], ' ');
  };

  take(/\s!([1-4])(?=\s)/, (m) => { priority = Number(m[1]) as Priority; });
  take(/\s#([\w\-.&]+)(?=\s)/, (m) => { course = m[1].replace(/[-_]/g, ' ').trim(); });

  const today = startOfDay(now);
  take(/\s(today|tod)(?=\s)/i, () => { day = today; });
  take(/\s(tonight)(?=\s)/i, () => { day = today; hour = 20; });
  take(/\s(tomorrow|tmr|tmrw|tom)(?=\s)/i, () => { day = addDays(today, 1); });
  take(/\sin\s+(\d+)\s+(day|days|week|weeks)(?=\s)/i, (m) => {
    const n = Number(m[1]) * (m[2].startsWith('week') ? 7 : 1);
    day = addDays(today, n);
  });
  take(new RegExp(`\\s(next\\s+)?${WD}(?=\\s)`, 'i'), (m) => {
    const target = weekdayIndex(m[2]);
    let diff = (target - today.getDay() + 7) % 7;
    if (m[1]) diff += 7; // "next fri" = the one after this week's
    day = addDays(today, diff);
  });
  take(/\s(\d{4})-(\d{2})-(\d{2})(?=\s)/, (m) => { day = new Date(+m[1], +m[2] - 1, +m[3]); });
  take(new RegExp(`\\s(\\d{1,2})(?:st|nd|rd|th)?\\s+${MON}(?=\\s)`, 'i'), (m) => { day = monthDay(+m[1], m[2], today); });
  take(new RegExp(`\\s${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?=\\s)`, 'i'), (m) => { day = monthDay(+m[2], m[1], today); });

  // Times: scan every candidate so a bare number earlier in the title ("set 7 5pm") doesn't block a later time.
  for (const m of text.matchAll(new RegExp(`\\s${TIME}(?=\\s)`, 'gi'))) {
    const [, h, mm, ap] = m;
    if (!(ap || mm || /at\s/i.test(m[0]))) continue; // a bare number is probably part of the title
    let H = Number(h);
    if (H > 23 || (mm && Number(mm) > 59) || (ap && H > 12)) continue;
    if (ap?.toLowerCase() === 'pm' && H < 12) H += 12;
    if (ap?.toLowerCase() === 'am' && H === 12) H = 0;
    hour = H;
    minute = mm ? Number(mm) : 0;
    text = text.slice(0, m.index) + ' ' + text.slice(m.index! + m[0].length);
    break;
  }

  if (hour !== undefined && !day) {
    day = today;
    const candidate = new Date(today);
    candidate.setHours(hour, minute);
    if (candidate < now) day = addDays(today, 1);
  }

  // Remove dangling connector words like "due", "by", "on" left at the end.
  let title = text.replace(/\s+/g, ' ').trim();
  title = title.replace(/\s+(due|by|on|at)$/i, '').replace(/^(due|by|on)\s+/i, '').trim();

  if (!day) return { title, course, priority };
  const due = new Date(day);
  if (hour !== undefined) due.setHours(hour, minute, 0, 0);
  return { title, course, priority, due, allDay: hour === undefined };
}

function weekdayIndex(w: string) {
  return WEEKDAYS.indexOf(w.slice(0, 3).toLowerCase());
}

function monthDay(d: number, mon: string, today: Date) {
  const m = MONTHS.indexOf(mon.slice(0, 3).toLowerCase());
  let date = new Date(today.getFullYear(), m, d);
  if (date < addDays(today, -60)) date = new Date(today.getFullYear() + 1, m, d);
  return date;
}
