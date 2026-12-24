export type Phase = 'work' | 'short' | 'long';
export interface PomoConfig { work: number; short: number; long: number; every: number }
export interface Timer { phase: Phase; endsAt?: number; remaining: number; round: number; taskId?: string; /** Length in ms when it differs from the settings, e.g. joining a friend part-way. */ span?: number }

export const minutesFor = (p: Phase, c: PomoConfig) => (p === 'work' ? c.work : p === 'short' ? c.short : c.long);

export const lengthOf = (t: Timer, c: PomoConfig) => t.span ?? minutesFor(t.phase, c) * 60_000;

export const initialTimer = (c: PomoConfig): Timer => ({ phase: 'work', remaining: c.work * 60_000, round: 1 });

/** Phase after the current one completes. `round` counts work sessions in the current cycle. */
export function nextPhase(t: Timer, c: PomoConfig): Timer {
  if (t.phase === 'work') {
    const phase: Phase = t.round % c.every === 0 ? 'long' : 'short';
    return { phase, remaining: minutesFor(phase, c) * 60_000, round: t.round, taskId: t.taskId };
  }
  const round = t.phase === 'long' ? 1 : t.round + 1;
  return { phase: 'work', remaining: c.work * 60_000, round, taskId: t.taskId };
}

export const remainingMs = (t: Timer, now = Date.now()) => (t.endsAt ? Math.max(0, t.endsAt - now) : t.remaining);

export const fmtClock = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
