export const DAY = 86_400_000;
export const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
export const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function startOfWeek(d: Date, monday: boolean) {
  const s = startOfDay(d);
  const shift = monday ? (s.getDay() + 6) % 7 : s.getDay();
  return addDays(s, -shift);
}

export function daysBetween(a: Date, b: Date) {
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY);
}

export function fmtTime(d: Date) {
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** Human label relative to `now`: Today, Tomorrow, Fri, 12 Jan. */
export function relDay(d: Date, now = new Date()) {
  const n = daysBetween(now, d);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1 && n < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

export function fmtDue(iso: string, allDay?: boolean, now = new Date()) {
  const d = new Date(iso);
  return allDay ? relDay(d, now) : `${relDay(d, now)} ${fmtTime(d)}`;
}

/** Value for <input type="datetime-local"> / "date". */
export function toInput(iso: string | undefined, allDay?: boolean) {
  if (!iso) return '';
  const d = new Date(iso);
  const day = dayKey(d);
  return allDay ? day : `${day}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function fromInput(v: string): { due?: string; allDay?: boolean } {
  if (!v) return { due: undefined, allDay: undefined };
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [y, m, d] = v.split('-').map(Number);
    return { due: new Date(y, m - 1, d).toISOString(), allDay: true };
  }
  return { due: new Date(v).toISOString(), allDay: false };
}
