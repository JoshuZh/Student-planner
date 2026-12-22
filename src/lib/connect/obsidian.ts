import { dayKey } from '../date';
import { dueToField, type Fields, type RemoteItem } from './merge';
import type { Adapter } from './sync';

/** The few file operations the sync needs, so it can be tested without a browser. Paths are relative to the vault. */
export interface Files {
  list(dir: string): Promise<string[]>;
  read(path: string): Promise<string | undefined>;
  write(path: string, text: string): Promise<void>;
  remove(path: string): Promise<void>;
}

export const ROOT = 'Planner';
const TASKS = `${ROOT}/Tasks.md`;
const NOTES = `${ROOT}/Notes`;
const TASKS_HEADER = '# Tasks\n\nSynced with Student Planner. Tick, edit or add tasks here; keep the ^sp codes.\n\n';

// ---- Tasks: one checkbox per line, in the format of the Obsidian Tasks plugin ----

const PRIO: Record<string, string> = { '1': '🔺', '2': '⏫', '3': '🔼', '4': '' };
const PRIO_BACK: Record<string, string> = { '🔺': '1', '⏫': '2', '🔼': '3', '🔽': '4', '⏬': '4' };
const EXTRAS = /(?:[➕⏳🛫❌]️?\s*\d{4}-\d{2}-\d{2}|🔁️?[^📅✅➕⏳🛫❌🔺⏫🔼🔽⏬^#]+)/gu;

export const toTag = (course: string) => course.trim().replace(/[^\p{L}\p{N}_/-]+/gu, '-').replace(/^-|-$/g, '');

export function taskLine(d: Fields, id: string, old = ''): string {
  const due = d.due ? (d.due.length > 10 ? new Date(d.due) : undefined) : undefined;
  const day = due ? dayKey(due) : d.due;
  const time = due ? `at ${String(due.getHours()).padStart(2, '0')}:${String(due.getMinutes()).padStart(2, '0')}` : '';
  const doneOn = d.done ? (old.match(/✅️?\s*(\d{4}-\d{2}-\d{2})/u)?.[1] ?? dayKey(new Date())) : '';
  return [`- [${d.done ? 'x' : ' '}] ${d.title.replace(/\s+/g, ' ').trim()}`, d.course && `#${toTag(d.course)}`, time, PRIO[d.priority], ...(old.match(EXTRAS) ?? []).map((x) => x.trim()), day && `📅 ${day}`, doneOn && `✅ ${doneOn}`, `^sp-${id}`].filter(Boolean).join(' ');
}

export function parseTaskLine(line: string): { id?: string; data: Fields } | undefined {
  const m = line.match(/^[-*+] \[(.)\] (.*)$/u);
  if (!m) return undefined;
  let text = m[2];
  const take = (re: RegExp) => { const x = text.match(re); if (x) text = (text.slice(0, x.index) + ' ' + text.slice(x.index! + x[0].length)).replace(/\s+/g, ' ').trim(); return x?.[1]; };
  const id = take(/\s\^sp-([\w-]+)\s*$/);
  const day = take(/📅️?\s*(\d{4}-\d{2}-\d{2})/u);
  take(/✅️?\s*(\d{4}-\d{2}-\d{2})/u);
  text = text.replace(EXTRAS, ' ').replace(/\s+/g, ' ').trim();
  const prio = take(/(🔺|⏫|🔼|🔽|⏬)️?/u);
  const time = day ? take(/(?:^|\s)at (\d{1,2}:\d{2})$/) : undefined;
  const course = take(/(?:^|\s)#([\p{L}\p{N}_/-]+)$/u);
  const [y, mo, dd] = (day ?? '').split('-').map(Number);
  const due = !day ? '' : time ? dueToField(new Date(y, mo - 1, dd, ...(time.split(':').map(Number) as [number, number])).toISOString(), false) : day;
  return { id, data: { title: text, due, done: /[xX]/.test(m[1]) ? 'yes' : '', priority: PRIO_BACK[prio ?? ''] ?? '4', course: course ?? '' } };
}

// ---- Notes: one file each, with the course in the properties block ----

export function parseNote(text: string): { front: string[]; id?: string; course: string; body: string } {
  const m = text.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n?---(?:\n|$)([\s\S]*)$/);
  const front = m ? m[1].split('\n').filter(Boolean) : [];
  const get = (k: string) => front.find((l) => l.startsWith(`${k}:`))?.slice(k.length + 1).trim().replace(/^(["'])(.*)\1$/, '$2');
  return { front, id: get('planner-id') || undefined, course: get('course') ?? '', body: (m ? m[2] : text.replace(/\r\n/g, '\n')).replace(/^\n+/, '').trimEnd() };
}

export function noteText(d: Fields, id: string, front: string[] = []): string {
  const keep = front.filter((l) => !/^(planner-id|course):/.test(l));
  const lines = [`planner-id: ${id}`, ...(d.course ? [`course: ${JSON.stringify(d.course)}`] : []), ...keep];
  return `---\n${lines.join('\n')}\n---\n\n${d.body.trimEnd()}\n`;
}

export const fileName = (title: string) => {
  const s = title.replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|[. ]+$/g, '').slice(0, 100).trim();
  return !s || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s) ? `Untitled${s ? ' ' + s : ''}` : s;
};

export function obsidianAdapter(files: Files): Adapter {
  const freePath = async (title: string, own?: string) => {
    const taken = new Set((await files.list(NOTES)).map((n) => n.toLowerCase()));
    const base = fileName(title);
    for (let i = 1; ; i++) {
      const name = `${base}${i > 1 ? ` ${i}` : ''}.md`;
      if (`${NOTES}/${name}` === own || !taken.has(name.toLowerCase())) return `${NOTES}/${name}`;
    }
  };
  const noteItem = (path: string, text: string): RemoteItem => {
    const n = parseNote(text);
    return { key: path, localId: n.id, data: { title: path.slice(NOTES.length + 1, -3), course: n.course, body: n.body } };
  };
  /** Change the line with this id (or matching text, for a line you typed yourself), or add one. */
  const writeLine = async (match: (line: string) => boolean, make: (old: string) => string) => {
    const lines = ((await files.read(TASKS)) ?? TASKS_HEADER).split('\n').map((l) => l.replace(/\r$/, ''));
    const i = lines.findIndex(match);
    if (i >= 0) lines[i] = make(lines[i]);
    else { while (lines.length && !lines[lines.length - 1].trim()) lines.pop(); if (!/^[-*+] \[/.test(lines[lines.length - 1] ?? '')) lines.push(''); lines.push(make(''), ''); }
    await files.write(TASKS, lines.join('\n'));
    return parseTaskLine(lines[i >= 0 ? i : lines.length - 2])!.data;
  };
  const hasId = (id: string) => (l: string) => l.trimEnd().endsWith(` ^sp-${id}`);

  return {
    async read(type) {
      if (type === 'task') {
        const out: RemoteItem[] = [];
        const seen = new Set<string>();
        for (const line of ((await files.read(TASKS)) ?? '').split('\n')) {
          const t = parseTaskLine(line.trimEnd());
          if (!t || !t.data.title) continue;
          if (t.id && !seen.has(t.id)) { seen.add(t.id); out.push({ key: t.id, localId: t.id, data: t.data }); }
          else if (!t.id && !t.data.done) out.push({ key: `new:${line.trimEnd()}`, data: t.data });
        }
        return out;
      }
      const out: RemoteItem[] = [];
      for (const name of await files.list(NOTES)) {
        if (!/\.md$/i.test(name)) continue;
        const path = `${NOTES}/${name}`;
        const text = await files.read(path);
        if (text !== undefined) out.push(noteItem(path, text));
      }
      return out;
    },
    async create(type, id, data) {
      if (type === 'task') return { key: id, localId: id, data: await writeLine(hasId(id), (old) => taskLine(data, id, old)) };
      const path = await freePath(data.title);
      const text = noteText(data, id);
      await files.write(path, text);
      return noteItem(path, text);
    },
    async push(type, key, changed, data) {
      if (type === 'task') return { key, localId: key, data: await writeLine(hasId(key), (old) => taskLine(data, key, old)) };
      const old = parseNote((await files.read(key)) ?? '');
      const path = changed.includes('title') ? await freePath(data.title, key) : key;
      const text = noteText(data, old.id ?? '', old.front);
      await files.write(path, text);
      if (path !== key) await files.remove(key);
      return noteItem(path, text);
    },
    async adopt(type, item, id) {
      if (type === 'task') {
        const line = item.key.replace(/^new:/, '');
        if (item.key !== line) await writeLine((l) => l.trimEnd() === line, (old) => `${old.trimEnd()} ^sp-${id}`);
        return { ...item, key: id, localId: id };
      }
      const text = (await files.read(item.key)) ?? '';
      if (item.localId !== id) {
        const n = parseNote(text);
        await files.write(item.key, noteText({ ...item.data, course: n.course, body: n.body }, id, n.front));
      }
      return item;
    },
  };
}

// ---- Browser folder access (Chrome and Edge) ----

type Dir = FileSystemDirectoryHandle & {
  queryPermission(o: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(o: { mode: 'readwrite' }): Promise<PermissionState>;
  keys(): AsyncIterable<string>;
};
declare global { interface Window { showDirectoryPicker?: (o: { id?: string; mode?: 'readwrite' }) => Promise<Dir> } }

export const supported = () => typeof window !== 'undefined' && !!window.showDirectoryPicker;
const missing = (e: unknown) => (e as DOMException).name === 'NotFoundError';

export function vaultFiles(vault: Dir): Files {
  const dirOf = async (path: string, create: boolean) => {
    let d: FileSystemDirectoryHandle = vault;
    for (const p of path.split('/').filter(Boolean)) d = await d.getDirectoryHandle(p, { create });
    return d;
  };
  const split = (path: string) => { const i = path.lastIndexOf('/'); return [path.slice(0, i), path.slice(i + 1)]; };
  return {
    async list(dir) {
      try { const out: string[] = []; for await (const k of (await dirOf(dir, false) as Dir).keys()) out.push(k); return out; }
      catch (e) { if (missing(e)) return []; throw e; }
    },
    async read(path) {
      const [d, n] = split(path);
      try { return await (await (await (await dirOf(d, false)).getFileHandle(n)).getFile()).text(); }
      catch (e) { if (missing(e)) return undefined; throw e; }
    },
    async write(path, text) {
      const [d, n] = split(path);
      const w = await (await (await dirOf(d, true)).getFileHandle(n, { create: true })).createWritable();
      await w.write(text);
      await w.close();
    },
    async remove(path) { const [d, n] = split(path); await (await dirOf(d, false)).removeEntry(n); },
  };
}

// Folder handles can only be remembered in IndexedDB.
function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('student-planner', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('handles');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const r = run(open.result.transaction('handles', mode).objectStore('handles'));
      r.onsuccess = () => { resolve(r.result); open.result.close(); };
      r.onerror = () => { reject(r.error); open.result.close(); };
    };
  });
}
export const saveVault = (d: Dir) => idb('readwrite', (s) => s.put(d, 'vault'));
export const loadVault = () => idb<Dir | undefined>('readonly', (s) => s.get('vault'));
export const forgetVault = () => idb('readwrite', (s) => s.delete('vault'));
export type VaultDir = Dir;
