import { describe, expect, it } from 'vitest';
import { fmtClock, initialTimer, nextPhase, remainingMs } from './pomodoro';

const c = { work: 25, short: 5, long: 15, every: 2 };

describe('pomodoro', () => {
  it('cycles work → short → work → long → work(round 1)', () => {
    let t = initialTimer(c);
    t = nextPhase(t, c); expect(t.phase).toBe('short');
    t = nextPhase(t, c); expect([t.phase, t.round]).toEqual(['work', 2]);
    t = nextPhase(t, c); expect(t.phase).toBe('long'); expect(t.remaining).toBe(15 * 60_000);
    t = nextPhase(t, c); expect([t.phase, t.round]).toEqual(['work', 1]);
  });
  it('computes remaining from endsAt and formats', () => {
    expect(remainingMs({ phase: 'work', remaining: 0, round: 1, endsAt: 10_000 }, 4_500)).toBe(5_500);
    expect(fmtClock(5_500)).toBe('00:06');
    expect(fmtClock(25 * 60_000)).toBe('25:00');
  });
});
