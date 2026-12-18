import type { State } from './types';
import { addTask } from './actions';
import { parseQuickAdd } from './lib/quickadd';
import { addDays, startOfDay } from './lib/date';
import { uid } from './lib/util';

/** Demo content so the app never looks empty on first open. */
export function sampleData(s: State): State {
  const lines = [
    'Read chapter 5 today #PSYC101 !3',
    'Lab report: enzyme kinetics fri 11:59pm #BIOL110 !1',
    'Problem set 7 tomorrow 5pm #MATH201 !2',
    'Essay outline in 4 days #ENGL150',
    'Email tutor about extension',
    'Review lecture slides wk 9 in 2 days #MATH201 !3',
    'Group presentation in 9 days 10am #BIOL110 !2',
  ];
  let next = s;
  for (const l of lines) next = addTask(next, parseQuickAdd(l));
  const course = (n: string) => next.courses.find((c) => c.name === n)?.id;
  const today = startOfDay(new Date());
  const ev = (title: string, dayOffset: number, h: number, dur: number, courseName: string, location: string) => {
    const start = addDays(today, dayOffset); start.setHours(h, 0, 0, 0);
    return { id: uid(), title, start: start.toISOString(), end: new Date(start.getTime() + dur * 3_600_000).toISOString(), allDay: false, courseId: course(courseName), location };
  };
  const events = [] as State['events'];
  for (let d = -7; d < 28; d++) {
    const wd = addDays(today, d).getDay();
    if (wd === 1 || wd === 3) events.push(ev('MATH201 Lecture', d, 9, 1, 'MATH201', 'Hall B'));
    if (wd === 2) events.push(ev('BIOL110 Lab', d, 14, 2, 'BIOL110', 'Science 204'));
    if (wd === 4) events.push(ev('PSYC101 Tutorial', d, 11, 1, 'PSYC101', 'Room 12'));
  }
  const t = next.tasks.find((x) => x.title.startsWith('Lab report'));
  if (t) t.subtasks = [{ id: uid(), title: 'Analyse data', done: true }, { id: uid(), title: 'Write discussion', done: false }, { id: uid(), title: 'References', done: false }];
  const m = course('MATH201');
  return {
    ...next,
    events: [...next.events, ...events],
    notes: [...next.notes, { id: uid(), title: 'Exam prep plan', body: 'Week 1: past papers\nWeek 2: weak topics (eigenvalues!)\nWeek 3: timed practice', courseId: m, updatedAt: new Date().toISOString() }],
    grades: m ? [...next.grades, { id: uid(), courseId: m, name: 'Assignment 1', weight: 15, score: 82 }, { id: uid(), courseId: m, name: 'Midterm', weight: 35, score: 71 }, { id: uid(), courseId: m, name: 'Final exam', weight: 50 }] : next.grades,
  };
}
