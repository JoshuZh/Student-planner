import type { Note, State, Task } from '../../types';
import { ensureCourse } from '../../actions';
import { dayKey } from '../date';
import { parseDay } from '../classes';
import { uid } from '../util';

// Two-way sync shared by Notion and Obsidian.
// Each linked item remembers how it looked on both sides after the last sync, so we can tell which side changed.
// Rules: a change on one side is copied to the other. If the same field changed on both, the planner wins,
// except note text, where the other version is kept as a second note. Deletions are never copied across.

export type Fields = Record<string, string>;
export type ItemType = 'task' | 'note';
/** `sameBody` means the text was not re-read because nothing changed since the last sync. */
export interface RemoteItem { key: string; localId?: string; data: Fields; sameBody?: boolean }
/** `local` and `remote` are snapshots: note text is stored as a hash to keep browser storage small. */
export interface Link { type: ItemType; localId: string; key: string; local: Fields; remote: Fields; gone?: boolean; seen?: string }

export interface Plan {
  /** Fields to change in the planner. */
  pull: { localId: string; data: Fields }[];
  /** New to the planner. */
  addLocal: RemoteItem[];
  /** Fields to change on the other side; `data` is the complete item. */
  push: { localId: string; key: string; changed: string[]; data: Fields }[];
  /** New to the other side. */
  create: { localId: string; data: Fields }[];
  /** Other-side note text that lost to a planner edit, to be kept as a copy. */
  copies: Fields[];
  links: Link[];
}

function hash(s: string) {
  let a = 5381, b = 52711;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31 + c) | 0; }
  return `${s.length}:${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}
export const snapshot = (d: Fields): Fields => (d.body === undefined ? d : { ...d, body: hash(d.body) });

const changedFields = (a: Fields, b: Fields) => Object.keys({ ...a, ...b }).filter((k) => (a[k] ?? '') !== (b[k] ?? ''));

export function planSync(type: ItemType, local: { id: string; data: Fields; create?: boolean }[], remote: RemoteItem[], allLinks: Link[]): Plan {
  const plan: Plan = { pull: [], addLocal: [], push: [], create: [], copies: [], links: [] };
  const localById = new Map(local.map((l) => [l.id, l]));
  const remoteByKey = new Map(remote.map((r) => [r.key, r]));
  const links = allLinks.filter((l) => l.type === type);
  const usedLocal = new Set(links.map((l) => l.localId));
  const usedKeys = new Set(links.map((l) => l.key));

  // Reconnecting: items we wrote earlier carry the planner's id, so link them again instead of duplicating.
  for (const r of remote) {
    const l = r.localId ? localById.get(r.localId) : undefined;
    if (!l || usedKeys.has(r.key) || usedLocal.has(l.id)) continue;
    usedKeys.add(r.key); usedLocal.add(l.id);
    links.push({ type, localId: l.id, key: r.key, local: snapshot(r.data), remote: snapshot(r.data) });
  }

  for (const link of links) {
    const l = localById.get(link.localId);
    // A file renamed on the other side keeps the planner's id.
    let r = remoteByKey.get(link.key);
    if (!r && l) { r = remote.find((x) => x.localId === link.localId && !usedKeys.has(x.key)); if (r) usedKeys.add(r.key); }
    if (!l || !r) { plan.links.push({ ...link, gone: true }); continue; }
    const remoteSnap = r.sameBody ? { ...snapshot(r.data), body: link.remote.body } : snapshot(r.data);
    const mine = changedFields(link.local, snapshot(l.data));
    const theirs = changedFields(link.remote, remoteSnap);
    const pulled = theirs.filter((k) => !mine.includes(k));
    if (theirs.includes('body') && mine.includes('body') && r.data.body !== l.data.body) plan.copies.push(r.data);
    const merged = { ...l.data, ...Object.fromEntries(pulled.map((k) => [k, r.data[k] ?? ''])) };
    if (pulled.length) plan.pull.push({ localId: l.id, data: Object.fromEntries(pulled.map((k) => [k, r.data[k] ?? ''])) });
    const pushed = mine.filter((k) => (r.data[k] ?? '') !== (l.data[k] ?? ''));
    if (pushed.length) plan.push.push({ localId: l.id, key: r.key, changed: pushed, data: merged });
    // The link is written as if the push worked; a failed push puts the old link back.
    plan.links.push({ type, localId: l.id, key: r.key, local: snapshot(merged), remote: remoteSnap, seen: link.seen });
  }
  for (const r of remote) if (!usedKeys.has(r.key)) plan.addLocal.push(usedLocal.has(r.localId ?? '') || localById.has(r.localId ?? '') ? { ...r, localId: undefined } : r);
  for (const l of local) if (!usedLocal.has(l.id) && l.create !== false) plan.create.push({ localId: l.id, data: l.data });
  return plan;
}

// ---- Planner items to and from plain fields ----

const courseName = (s: State, id?: string) => s.courses.find((c) => c.id === id)?.name ?? '';

export const dueToField = (due?: string, allDay?: boolean) => (!due ? '' : allDay ? dayKey(new Date(due)) : new Date(due).toISOString().slice(0, 16) + 'Z');
export function dueFromField(v: string): Pick<Task, 'due' | 'allDay'> {
  if (!v) return { due: undefined, allDay: undefined };
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return { due: parseDay(v).toISOString(), allDay: true };
  const d = new Date(v);
  return isNaN(d.getTime()) ? { due: undefined, allDay: undefined } : { due: d.toISOString(), allDay: false };
}

export const taskFields = (s: State, t: Task): Fields => ({ title: t.title, due: dueToField(t.due, t.allDay), done: t.done ? 'yes' : '', priority: String(t.priority), course: courseName(s, t.courseId) });
export const noteFields = (s: State, n: Note): Fields => ({ title: n.title, body: n.body, course: courseName(s, n.courseId) });

export const localTasks = (s: State) => s.tasks.map((t) => ({ id: t.id, data: taskFields(s, t), create: !t.done }));
export const localNotes = (s: State) => s.notes.map((n) => ({ id: n.id, data: noteFields(s, n), create: !!(n.title.trim() || n.body.trim()) }));

function taskPatch(s: State, d: Fields): [State, Partial<Task>] {
  const p: Partial<Task> = {};
  if (d.title) p.title = d.title;
  if ('due' in d) Object.assign(p, dueFromField(d.due));
  if ('done' in d) { p.done = d.done === 'yes'; p.doneAt = p.done ? new Date().toISOString() : undefined; }
  if ('priority' in d) p.priority = ([1, 2, 3, 4].includes(Number(d.priority)) ? Number(d.priority) : 4) as Task['priority'];
  if ('course' in d) { const [s2, id] = ensureCourse(s, d.course || undefined); s = s2; p.courseId = id; }
  return [s, p];
}

function notePatch(s: State, d: Fields): [State, Partial<Note>] {
  const p: Partial<Note> = {};
  if ('title' in d) p.title = d.title;
  if ('body' in d) p.body = d.body;
  if ('course' in d) { const [s2, id] = ensureCourse(s, d.course || undefined); s = s2; p.courseId = id; }
  return [s, p];
}

/** Bring the other side's changes into the planner. `before` is the state the plan was made from: anything edited since is left alone. */
export function applyPlan(s: State, type: ItemType, plan: Pick<Plan, 'pull' | 'copies'> & { add: { id: string; data: Fields }[] }, before: State): State {
  const now = new Date().toISOString();
  if (type === 'task') {
    for (const { localId, data } of plan.pull) {
      const cur = s.tasks.find((t) => t.id === localId), old = before.tasks.find((t) => t.id === localId);
      if (!cur || !old) continue;
      const a = taskFields(s, cur), b = taskFields(before, old);
      const [s2, p] = taskPatch(s, Object.fromEntries(Object.entries(data).filter(([k]) => a[k] === b[k])));
      s = { ...s2, tasks: s2.tasks.map((t) => (t.id === localId ? { ...t, ...p } : t)) };
    }
    for (const { id, data } of plan.add) {
      if (s.tasks.some((t) => t.id === id)) continue;
      const [s2, p] = taskPatch(s, data);
      s = { ...s2, tasks: [...s2.tasks, { id, title: 'Untitled', priority: 4, done: false, subtasks: [], createdAt: now, ...p }] };
    }
    return s;
  }
  for (const { localId, data } of plan.pull) {
    const cur = s.notes.find((n) => n.id === localId), old = before.notes.find((n) => n.id === localId);
    if (!cur || !old) continue;
    const a = noteFields(s, cur), b = noteFields(before, old);
    const [s2, p] = notePatch(s, Object.fromEntries(Object.entries(data).filter(([k]) => a[k] === b[k])));
    s = { ...s2, notes: s2.notes.map((n) => (n.id === localId ? { ...n, ...p, updatedAt: now } : n)) };
  }
  const copies = plan.copies.map((d) => ({ id: uid(), data: { ...d, title: `${d.title || 'Untitled'} (other version)` } }));
  for (const { id, data } of [...plan.add, ...copies]) {
    if (s.notes.some((n) => n.id === id)) continue;
    const [s2, p] = notePatch(s, data);
    s = { ...s2, notes: [...s2.notes, { id, title: '', body: '', updatedAt: now, ...p }] };
  }
  return s;
}
