import type { Course, State, Task } from './types';
import type { Parsed } from './lib/quickadd';
import { pickColor, uid } from './lib/util';

export function ensureCourse(s: State, name?: string): [State, string | undefined] {
  if (!name) return [s, undefined];
  const found = s.courses.find((c) => c.name.toLowerCase() === name.toLowerCase())
    ?? s.courses.find((c) => c.name.toLowerCase().replace(/\s+/g, '').startsWith(name.toLowerCase().replace(/\s+/g, '')));
  if (found) return [s, found.id];
  const c: Course = { id: uid(), name, color: pickColor(s.courses.length) };
  return [{ ...s, courses: [...s.courses, c] }, c.id];
}

export function addTask(s: State, p: Parsed, defaults: Partial<Task> = {}): State {
  const [s2, courseId] = ensureCourse(s, p.course);
  const t: Task = {
    id: uid(), title: p.title, priority: p.priority, done: false, subtasks: [], createdAt: new Date().toISOString(),
    ...defaults,
    ...(p.due ? { due: p.due.toISOString(), allDay: p.allDay } : {}),
    ...(courseId ? { courseId } : {}),
  };
  return { ...s2, tasks: [...s2.tasks, t] };
}

export const patchTask = (s: State, id: string, patch: Partial<Task>): State => ({
  ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
});

export const toggleTask = (s: State, id: string): State => {
  const t = s.tasks.find((x) => x.id === id);
  if (!t) return s;
  return patchTask(s, id, { done: !t.done, doneAt: !t.done ? new Date().toISOString() : undefined });
};

export const deleteTask = (s: State, id: string): State => ({ ...s, tasks: s.tasks.filter((t) => t.id !== id) });

/** Sort: overdue/earliest due first, then priority, then creation. */
export function sortTasks(a: Task, b: Task) {
  const da = a.due ? Date.parse(a.due) : Infinity;
  const db = b.due ? Date.parse(b.due) : Infinity;
  if (da !== db) return da - db;
  if (a.priority !== b.priority) return a.priority - b.priority;
  return a.createdAt.localeCompare(b.createdAt);
}
