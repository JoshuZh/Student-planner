import { describe, expect, it } from 'vitest';
import { classKind, classesOn, courseCode, eventsOn, findCourse, isClassEvent, layoutDay, nextClassDay, runsOn } from './classes';
import { mergeFeed } from './sync';
import { initialState } from '../store';
import type { CalEvent, ClassSlot, Feed } from '../types';

const slot = (p: Partial<ClassSlot> = {}): ClassSlot => ({ id: 's', courseId: 'c', kind: 'Lecture', day: 1, start: '09:00', end: '11:00', ...p });
const course = { id: 'c', name: 'COMP1511', color: '#000' };

describe('course codes', () => {
  it('finds codes and ignores rooms, weeks and months', () => {
    expect(courseCode('COMP1511-5253_00184 Lecture')).toBe('COMP1511');
    expect(courseCode('Tutorial MATH 201')).toBe('MATH201');
    expect(courseCode('ROOM 101, WEEK 2026, DEC 2026')).toBeUndefined();
    expect(courseCode('lunch 1200')).toBeUndefined();
  });
  it('matches names in any case', () => expect(findCourse([course], 'comp1511')?.id).toBe('c'));
  it('matches a renamed course by code', () => expect(findCourse([{ ...course, name: 'COMP1511 Programming' }], 'COMP1511')?.id).toBe('c'));
  it('names class types', () => { expect(classKind('COMP1511 Tut 3')).toBe('Tutorial'); expect(classKind('Dentist')).toBeUndefined(); });
});

describe('weekly classes', () => {
  it('respects dates and teaching weeks', () => {
    const s = slot({ from: '2027-02-15', to: '2027-04-30', weeks: [1, 3] });
    expect(runsOn(s, new Date(2027, 1, 15))).toBe(true);
    expect(runsOn(s, new Date(2027, 1, 22))).toBe(false);
    expect(runsOn(s, new Date(2027, 2, 1))).toBe(true);
    expect(runsOn(s, new Date(2027, 1, 8))).toBe(false);
    expect(runsOn(slot(), new Date(2027, 1, 16))).toBe(false);
  });
  it('shows the same class from two sources once, and finds the next class day', () => {
    const d = new Date(2027, 1, 15);
    const ev: CalEvent = { id: 'e', title: 'COMP1511 Lecture', start: new Date(2027, 1, 15, 9).toISOString(), end: new Date(2027, 1, 15, 11).toISOString(), allDay: false, courseId: 'c' };
    const s = { ...initialState(), courses: [course], events: [ev], classes: [slot({ from: '2027-02-15' })] };
    expect(eventsOn(s, d)).toHaveLength(2);
    expect(classesOn(s, d).map((e) => e.slotId)).toEqual(['s']);
    expect(nextClassDay(s, new Date(2026, 11, 22))).toEqual(d);
  });
  it('puts overlapping blocks side by side', () => {
    const p = layoutDay([{ startMin: 540, endMin: 660 }, { startMin: 600, endMin: 660 }, { startMin: 660, endMin: 720 }]);
    expect(p.map((x) => [x.lane, x.lanes])).toEqual([[0, 2], [1, 2], [0, 1]]);
  });
});

describe('courses from connected calendars', () => {
  const feed = (kind: Feed['kind']): Feed => ({ id: 'f', name: 'x', url: 'x', kind, color: '#000', importMode: 'none' });
  const ev = (title: string, extra = {}) => ({ uid: title, title, start: new Date(2027, 1, 15, 9), end: new Date(2027, 1, 15, 10), allDay: false, ...extra });
  it('creates one course per code from class titles', () => {
    const f = feed('timetable');
    const s = mergeFeed({ ...initialState(), feeds: [f] }, f, [ev('COMP1511 Lecture'), ev('Tutorial - COMP1511'), ev('Seminar', { description: 'MATH1081 group 4' })]);
    expect(s.courses.map((c) => c.name)).toEqual(['COMP1511', 'MATH1081']);
    expect(s.events.every((e) => isClassEvent(e, s.feeds))).toBe(true);
  });
  it('does not turn Outlook colour labels into courses', () => {
    const f = feed('outlook');
    const s = mergeFeed({ ...initialState(), feeds: [f] }, f, [ev('Dentist', { categories: 'Red category' })]);
    expect(s.courses).toHaveLength(0);
    expect(isClassEvent(s.events[0], s.feeds)).toBe(false);
  });
});
