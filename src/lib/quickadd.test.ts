import { describe, expect, it } from 'vitest';
import { parseQuickAdd } from './quickadd';

const now = new Date(2026, 11, 16, 10, 0); // Wed 16 Dec 2026, 10:00

describe('parseQuickAdd', () => {
  it('parses weekday, time, course and priority', () => {
    const p = parseQuickAdd('Essay draft due fri 5pm #HIST101 !1', now);
    expect(p.title).toBe('Essay draft');
    expect(p.course).toBe('HIST101');
    expect(p.priority).toBe(1);
    expect(p.due).toEqual(new Date(2026, 11, 18, 17, 0));
    expect(p.allDay).toBe(false);
  });
  it('handles tomorrow as an all-day date', () => {
    const p = parseQuickAdd('Read chapter 4 tomorrow', now);
    expect(p.title).toBe('Read chapter 4');
    expect(p.due).toEqual(new Date(2026, 11, 17));
    expect(p.allDay).toBe(true);
  });
  it('keeps bare numbers in the title', () => {
    const p = parseQuickAdd('Do problems 3 to 7', now);
    expect(p.title).toBe('Do problems 3 to 7');
    expect(p.due).toBeUndefined();
  });
  it('parses day-month and month-day', () => {
    expect(parseQuickAdd('Exam 20 jan', now).due).toEqual(new Date(2027, 0, 20));
    expect(parseQuickAdd('Exam dec 30', now).due).toEqual(new Date(2026, 11, 30));
  });
  it('rolls a past time today to tomorrow', () => {
    const p = parseQuickAdd('Call mum at 9', now);
    expect(p.due).toEqual(new Date(2026, 11, 17, 9, 0));
  });
  it('same weekday means today, "next" adds a week', () => {
    expect(parseQuickAdd('Lab wednesday', now).due).toEqual(new Date(2026, 11, 16));
    expect(parseQuickAdd('Lab next fri', now).due).toEqual(new Date(2026, 11, 25));
  });
  it('finds a time after a bare number', () => {
    const p = parseQuickAdd('Problem set 7 tomorrow 5pm', now);
    expect(p.title).toBe('Problem set 7');
    expect(p.due).toEqual(new Date(2026, 11, 17, 17, 0));
  });
  it('supports in N days and 24h time', () => {
    const p = parseQuickAdd('Quiz in 3 days 14:30', now);
    expect(p.due).toEqual(new Date(2026, 11, 19, 14, 30));
    expect(p.title).toBe('Quiz');
  });
  it('multi-word course with dashes', () => {
    expect(parseQuickAdd('Notes #Linear-Algebra', now).course).toBe('Linear Algebra');
  });
});
