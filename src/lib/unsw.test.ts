import { describe, expect, it } from 'vitest';
import { applyOffers, autoPick, chooseOption, coursesToFill, overlaps, parseOffer, parseWeeks } from './unsw';
import { initialState } from '../store';

const cls = (class_id: number, activity: string, day: string, time: string, status = 'Open', weeks = '1-5,7-10') =>
  ({ class_id, activity, status, section: 'A', offering_period: '15/02/2027 - 16/05/2027', times: [{ day, time, weeks, location: 'Room (K-1)' }] });
const raw = (code: string, classes: ReturnType<typeof cls>[]) => ({ course_code: code, course_name: code, classes });

describe('UNSW lookup', () => {
  it('reads weeks', () => { expect(parseWeeks('1-3,5')).toEqual([1, 2, 3, 5]); expect(parseWeeks('')).toEqual([]); });
  it('reads classes, dates and split rows', () => {
    const c = cls(1, 'Lecture', 'Mon', '9:00 - 11:00', 'Open', '1-5');
    c.times.push({ ...c.times[0], weeks: '7-10' });
    const o = parseOffer(raw('COMP1511', [c, { ...cls(2, 'Online', 'Mon', ''), times: [] }]), 'T1', 2027);
    expect([o.from, o.to]).toEqual(['2027-02-15', '2027-05-16']);
    expect(o.options).toHaveLength(1);
    expect(o.options[0].times).toEqual([{ day: 1, start: '09:00', end: '11:00', location: 'Room (K-1)', weeks: [1, 2, 3, 4, 5, 7, 8, 9, 10] }]);
  });
  it('avoids clashes and full classes', () => {
    const a = parseOffer(raw('COMP1511', [cls(1, 'Lecture', 'Mon', '09:00 - 11:00')]), 'T1', 2027);
    const b = parseOffer(raw('MATH1081', [cls(2, 'Tutorial', 'Mon', '10:00 - 11:00'), cls(3, 'Tutorial', 'Tue', '10:00 - 11:00', 'Full'), cls(4, 'Tutorial', 'Wed', '10:00 - 11:00')]), 'T1', 2027);
    const p = autoPick([a, b], []);
    expect(p.get(b)!.map((o) => o.id)).toEqual(['4']);
    expect(autoPick([b], [{ day: 3, start: '09:00', end: '12:00' }]).get(b)!.map((o) => o.id)).toEqual(['2']);
  });
  it('fills, swaps and does not refill', () => {
    const offer = parseOffer(raw('COMP1511', [cls(1, 'Lecture', 'Mon', '09:00 - 11:00'), cls(2, 'Lecture', 'Tue', '09:00 - 11:00')]), 'T1', 2027);
    let s = { ...initialState(), courses: [{ id: 'c', name: 'COMP1511', color: '#000' }] };
    expect(coursesToFill(s, 'T1', 2027)).toHaveLength(1);
    s = applyOffers(s, [{ courseId: 'c', offer }]);
    expect(s.classes.map((c) => c.day)).toEqual([1]);
    s = chooseOption(s, 'c', offer.options[1]);
    expect(s.classes.map((c) => c.day)).toEqual([2]);
    expect(coursesToFill(s, 'T1', 2027)).toHaveLength(0);
  });
  it('leaves courses alone that a calendar already covers, and plans around them', () => {
    const at = (h: number, i: number) => new Date(2027, 1, 15 + 7 * i, h).toISOString();
    const events = [0, 1, 2].map((i) => ({ id: `e${i}`, title: 'PHYS1121 Lab', start: at(9, i), end: at(11, i), allDay: false, courseId: 'p' }));
    const s = { ...initialState(), events, courses: [{ id: 'p', name: 'PHYS1121', color: '#000' }, { id: 'c', name: 'COMP1511', color: '#000' }] };
    expect(coursesToFill(s, 'T1', 2027).map((c) => c.id)).toEqual(['c']);
    const offer = parseOffer(raw('COMP1511', [cls(1, 'Lecture', 'Mon', '10:00 - 12:00'), cls(2, 'Lecture', 'Tue', '10:00 - 12:00', 'Full')]), 'T1', 2027);
    expect(applyOffers(s, [{ courseId: 'c', offer }]).classes.map((c) => c.day)).toEqual([2]);
  });
  it('back to back is not a clash', () => expect(overlaps({ day: 1, start: '09:00', end: '10:00' }, { day: 1, start: '10:00', end: '11:00' })).toBe(false));
});
