import { describe, expect, it } from 'vitest';
import { mergeFeed, removeFeed } from './sync';
import { initialState } from '../store';
import type { Feed } from '../types';
import type { IcsEvent } from './ics';

const feed: Feed = { id: 'f1', name: 'Canvas', url: 'x', kind: 'canvas', color: '#000', importMode: 'assignments' };
const evs: IcsEvent[] = [
  { uid: 'event-assignment-1', title: 'Lab 1 [CHEM101 - Chem]', start: new Date(2026, 11, 20, 23, 59), allDay: false },
  { uid: 'event-calendar-2', title: 'Lecture [CHEM101 - Chem]', start: new Date(2026, 11, 21, 9), end: new Date(2026, 11, 21, 10), allDay: false },
];

describe('mergeFeed', () => {
  it('creates tasks for assignments, events for the rest, and one course', () => {
    const s0 = { ...initialState(), feeds: [feed] };
    const s = mergeFeed(s0, feed, evs);
    expect(s.tasks).toHaveLength(1);
    expect(s.tasks[0].title).toBe('Lab 1');
    expect(s.events).toHaveLength(1);
    expect(s.courses.map((c) => c.name)).toEqual(['CHEM101']);
    expect(s.tasks[0].courseId).toBe(s.courses[0].id);
    expect(s.feeds[0].lastSync).toBeTruthy();
  });
  it('re-sync updates in place and keeps completion', () => {
    const s0 = { ...initialState(), feeds: [feed] };
    let s = mergeFeed(s0, feed, evs);
    s = { ...s, tasks: s.tasks.map((t) => ({ ...t, done: true })) };
    const moved = [{ ...evs[0], start: new Date(2026, 11, 22) }, evs[1]];
    s = mergeFeed(s, feed, moved);
    expect(s.tasks).toHaveLength(1);
    expect(s.tasks[0].done).toBe(true);
    expect(new Date(s.tasks[0].due!).getDate()).toBe(22);
    expect(s.events).toHaveLength(1);
    expect(s.courses).toHaveLength(1);
  });
  it('removeFeed drops its events and open tasks', () => {
    const s0 = { ...initialState(), feeds: [feed] };
    const s = removeFeed(mergeFeed(s0, feed, evs), 'f1');
    expect(s.events).toHaveLength(0);
    expect(s.tasks).toHaveLength(0);
    expect(s.feeds).toHaveLength(0);
  });
});
