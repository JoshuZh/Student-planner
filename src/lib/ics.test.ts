import { describe, expect, it } from 'vitest';
import { cleanTitle, guessCourse, isAssignment, normaliseFeedUrl, parseIcs } from './ics';

const from = new Date(2026, 0, 1);
const to = new Date(2027, 11, 31);

const canvas = `BEGIN:VCALENDAR\r
VERSION:2.0\r
BEGIN:VEVENT\r
UID:event-assignment-12345\r
DTSTART:20261218T125900Z\r
DTEND:20261218T125900Z\r
SUMMARY:Lab report 3 [CHEM 101 - General Chem]\r
DESCRIPTION:Submit via Canvas\\, please\\nThanks\r
URL;VALUE=URI:https://canvas.example/courses/1/assignments/12345\r
BEGIN:VALARM\r
TRIGGER:-PT15M\r
END:VALARM\r
END:VEVENT\r
BEGIN:VEVENT\r
UID:event-calendar-event-9\r
DTSTART;VALUE=DATE:20261220\r
SUMMARY:Study group with a very long title that is\r
  folded over lines [CHEM 101 - General Chem]\r
END:VEVENT\r
END:VCALENDAR`;

describe('parseIcs', () => {
  it('parses Canvas events, escapes, folding and nested alarms', () => {
    const evs = parseIcs(canvas, from, to);
    expect(evs).toHaveLength(2);
    expect(evs[0].start.toISOString()).toBe('2026-12-18T12:59:00.000Z');
    expect(evs[0].description).toBe('Submit via Canvas, please\nThanks');
    expect(evs[0].url).toContain('assignments/12345');
    expect(evs[1].allDay).toBe(true);
    expect(evs[1].title).toContain('very long title that is folded');
  });
  it('detects assignments and courses', () => {
    const [a, b] = parseIcs(canvas, from, to);
    expect(isAssignment(a, 'assignments')).toBe(true);
    expect(isAssignment(b, 'assignments')).toBe(false);
    expect(guessCourse(a)).toBe('CHEM 101 - General Chem');
    expect(cleanTitle(a.title)).toBe('Lab report 3');
  });
  it('expands weekly recurring classes with BYDAY, COUNT and EXDATE', () => {
    const ics = `BEGIN:VEVENT
UID:lecture
DTSTART;TZID=AUS Eastern Standard Time:20260302T090000
DTEND;TZID=AUS Eastern Standard Time:20260302T100000
RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4
EXDATE;TZID=AUS Eastern Standard Time:20260304T090000
SUMMARY:Lecture
END:VEVENT`;
    const evs = parseIcs(ics, from, to);
    expect(evs.map((e) => e.start.getDate())).toEqual([2, 9, 11]);
    expect(evs[0].end!.getHours()).toBe(10);
  });
  it('uses Moodle categories as course and skips cancelled', () => {
    const ics = `BEGIN:VEVENT
UID:1@moodle
DTSTART:20261201T100000Z
SUMMARY:Essay is due
CATEGORIES:ENG202
END:VEVENT
BEGIN:VEVENT
UID:2@moodle
STATUS:CANCELLED
DTSTART:20261201T100000Z
SUMMARY:Gone
END:VEVENT`;
    const evs = parseIcs(ics, from, to);
    expect(evs).toHaveLength(1);
    expect(guessCourse(evs[0])).toBe('ENG202');
    expect(cleanTitle(evs[0].title)).toBe('Essay');
  });
  it('normalises webcal links', () => {
    expect(normaliseFeedUrl(' webcal://x.com/a.ics')).toBe('https://x.com/a.ics');
  });
});
