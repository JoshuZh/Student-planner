import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { State } from '../../types';
import { initialState } from '../../store';
import type { Link } from './merge';
import { fromNotionMd, notionAdapter, toNotionMd } from './notion';
import { obsidianAdapter, parseNote, parseTaskLine, taskLine, type Files } from './obsidian';
import { runSync, type Adapter } from './sync';

const task = (id: string, title: string, p = {}) => ({ id, title, priority: 4 as const, done: false, subtasks: [], createdAt: '', ...p });
const note = (id: string, title: string, body: string) => ({ id, title, body, updatedAt: '' });

function harness(adapter: Adapter, start: Partial<State>) {
  const h = { state: { ...initialState(), ...start } as State, links: [] as Link[], sync: async () => runSync(adapter, () => h.state, (fn) => { h.state = fn(h.state); }, h.links, (l) => { h.links = l; }) };
  return h;
}

describe('Obsidian lines', () => {
  it('round-trips a task', () => {
    const d = { title: 'Lab report', due: new Date(2027, 1, 15, 17, 30).toISOString().slice(0, 16) + 'Z', done: '', priority: '1', course: 'BIOL 110' };
    const line = taskLine(d, 'abc');
    expect(line).toBe('- [ ] Lab report #BIOL-110 at 17:30 🔺 📅 2027-02-15 ^sp-abc');
    expect(parseTaskLine(line)).toEqual({ id: 'abc', data: { ...d, course: 'BIOL-110' } });
  });
  it('reads Tasks plugin lines and keeps fields it does not use', () => {
    const l = '- [x] Read ch. 5 🔁 every week ⏳ 2027-02-10 📅 2027-02-12 ✅ 2027-02-11 ^sp-q1';
    expect(parseTaskLine(l)!.data).toEqual({ title: 'Read ch. 5', due: '2027-02-12', done: 'yes', priority: '4', course: '' });
    expect(taskLine({ ...parseTaskLine(l)!.data, title: 'Read ch. 6' }, 'q1', l)).toBe('- [x] Read ch. 6 🔁 every week ⏳ 2027-02-10 📅 2027-02-12 ✅ 2027-02-11 ^sp-q1');
  });
  it('ignores other lines', () => { expect(parseTaskLine('  - [ ] nested')).toBeUndefined(); expect(parseTaskLine('- bullet')).toBeUndefined(); });
});

describe('Obsidian sync', () => {
  let disk: Map<string, string>; let files: Files;
  beforeEach(() => {
    disk = new Map();
    files = {
      list: async (d) => [...disk.keys()].filter((k) => k.startsWith(d + '/')).map((k) => k.slice(d.length + 1)),
      read: async (p) => disk.get(p), write: async (p, t) => void disk.set(p, t), remove: async (p) => void disk.delete(p),
    };
  });
  const start = () => harness(obsidianAdapter(files), { tasks: [task('t1', 'Essay'), task('t2', 'Old', { done: true })], notes: [note('n1', 'Week 1: intro', 'Hello')] });

  it('writes open tasks and notes, then settles', async () => {
    const h = start();
    await h.sync();
    expect(disk.get('Planner/Tasks.md')).toContain('- [ ] Essay ^sp-t1');
    expect(disk.get('Planner/Tasks.md')).not.toContain('Old');
    expect(parseNote(disk.get('Planner/Notes/Week 1 intro.md')!)).toMatchObject({ id: 'n1', body: 'Hello' });
    const files1 = new Map(disk), again = await h.sync();
    expect([again.pulled, again.pushed]).toEqual([0, 0]);
    expect(disk).toEqual(files1);
    expect(h.state.notes[0].title).toBe('Week 1: intro');
  });
  it('brings back ticks, new lines, edits and new files', async () => {
    const h = start();
    await h.sync();
    disk.set('Planner/Tasks.md', disk.get('Planner/Tasks.md')!.replace('- [ ] Essay', '- [x] Essay') + '- [ ] Buy pens 📅 2027-02-15\n');
    disk.set('Planner/Notes/Week 1 intro.md', disk.get('Planner/Notes/Week 1 intro.md')!.replace('Hello', 'Hello world').replace('---\n\n', 'tags: [x]\n---\n\n'));
    disk.set('Planner/Notes/Ideas.md', 'Fresh');
    await h.sync();
    expect(h.state.tasks.find((t) => t.id === 't1')!.done).toBe(true);
    expect(h.state.tasks.filter((t) => t.title === 'Buy pens')).toHaveLength(1);
    expect(h.state.notes.map((n) => [n.title, n.body])).toEqual([['Week 1: intro', 'Hello world'], ['Ideas', 'Fresh']]);
    await h.sync();
    expect(h.state.tasks).toHaveLength(3);
    expect(h.state.notes).toHaveLength(2);
    h.state = { ...h.state, notes: h.state.notes.map((n) => (n.id === 'n1' ? { ...n, title: 'Renamed' } : n)) };
    await h.sync();
    expect([...disk.keys()].sort()).toEqual(['Planner/Notes/Ideas.md', 'Planner/Notes/Renamed.md', 'Planner/Tasks.md']);
    expect(disk.get('Planner/Notes/Renamed.md')).toContain('tags: [x]');
  });
  it('keeps both versions when a note changed on both sides', async () => {
    const h = start();
    await h.sync();
    disk.set('Planner/Notes/Week 1 intro.md', disk.get('Planner/Notes/Week 1 intro.md')!.replace('Hello', 'Theirs'));
    h.state = { ...h.state, notes: [{ ...h.state.notes[0], body: 'Mine' }] };
    await h.sync();
    expect(h.state.notes.map((n) => n.body)).toEqual(['Mine', 'Theirs']);
    expect(disk.get('Planner/Notes/Week 1 intro.md')).toContain('Mine');
  });
  it('follows files renamed in Obsidian and never deletes', async () => {
    const h = start();
    await h.sync();
    disk.set('Planner/Notes/New name.md', disk.get('Planner/Notes/Week 1 intro.md')!); disk.delete('Planner/Notes/Week 1 intro.md');
    await h.sync();
    expect(h.state.notes.map((n) => n.title)).toEqual(['New name']);
    h.state = { ...h.state, tasks: [] };
    disk.delete('Planner/Notes/New name.md');
    await h.sync();
    expect(h.state.tasks).toHaveLength(0);
    expect(disk.get('Planner/Tasks.md')).toContain('Essay');
    expect(h.state.notes).toHaveLength(1);
  });
  it('links again after reconnecting instead of duplicating', async () => {
    const h = start();
    await h.sync();
    h.links = [];
    await h.sync();
    expect(h.state.tasks).toHaveLength(2);
    expect(h.state.notes).toHaveLength(1);
    expect(disk.size).toBe(2);
  });
  it('gives a duplicated file its own identity', async () => {
    const h = start();
    await h.sync();
    disk.set('Planner/Notes/Copy.md', disk.get('Planner/Notes/Week 1 intro.md')!);
    await h.sync(); await h.sync();
    expect(h.state.notes).toHaveLength(2);
    expect(new Set(h.links.map((l) => l.localId)).size).toBe(h.links.length);
  });
});

describe('Notion sync', () => {
  it('escapes symbols and blank lines both ways', () => {
    const s = 'Costs $5\n\n- [ ] a < b\n> quote\n```\nx < $y\n```';
    expect(toNotionMd(s)).toBe('Costs \\$5\n<empty-block/>\n- [ ] a \\< b\n> quote\n```\nx < $y\n```');
    expect(fromNotionMd(toNotionMd(s))).toBe(s);
  });

  /** A small in-memory Notion with the endpoints the adapter uses. */
  function fakeNotion() {
    const pages: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
    let failPatch = false;
    const shape = (props: any) => Object.fromEntries(Object.entries(props).map(([k, v]: any) => [k, v.title ? { type: 'title', title: v.title.map((t: any) => ({ plain_text: t.text.content })) } : v.rich_text ? { type: 'rich_text', rich_text: v.rich_text.map((t: any) => ({ plain_text: t.text.content })) } : v])); // eslint-disable-line @typescript-eslint/no-explicit-any
    vi.stubGlobal('fetch', async (url: string, o: RequestInit) => {
      const path = url.replace('/api/notion/v1/', ''), body = o.body ? JSON.parse(o.body as string) : undefined;
      const ok = (j: unknown) => new Response(JSON.stringify(j));
      const [, id, md] = path.split('/');
      const now = new Date().toISOString();
      if (path.startsWith('data_sources/')) return ok({ results: pages.filter((p) => p.ds === id), has_more: false });
      if (path === 'pages') { const p = { object: 'page', id: `p${pages.length}`, ds: body.parent.data_source_id, properties: shape(body.properties), md: body.markdown ?? '', last_edited_time: now }; pages.push(p); return ok(p); }
      const p = pages.find((x) => x.id === id);
      if (o.method === 'PATCH') {
        if (failPatch) return new Response('{"message":"nope"}', { status: 400 });
        p.last_edited_time = now;
        if (md) p.md = body.replace_content.new_str; else Object.assign(p.properties, shape(body.properties));
      }
      return ok(md ? { markdown: p.md, truncated: false, unknown_block_ids: [] } : p);
    });
    return { pages, fail: (v: boolean) => { failPatch = v; } };
  }

  it('syncs both ways and retries a failed write', async () => {
    const n = fakeNotion();
    const h = harness(notionAdapter({ token: 't', tasks: 'T', notes: 'N' }), { tasks: [task('t1', 'Essay', { due: new Date(2027, 1, 15).toISOString(), allDay: true })], notes: [note('n1', 'Plan', 'a\n\nb $5')] });
    await h.sync();
    expect(n.pages.map((p) => p.ds)).toEqual(['T', 'N']);
    expect(n.pages[0].properties.Due).toEqual({ date: { start: '2027-02-15' } });
    expect((await h.sync()).pushed).toBe(0);

    n.pages[0].properties.Done = { checkbox: true };
    n.pages[1].md = 'changed in Notion';
    await h.sync();
    expect(h.state.tasks[0].done).toBe(true);
    expect(h.state.notes[0].body).toBe('changed in Notion');

    h.state = { ...h.state, tasks: [{ ...h.state.tasks[0], title: 'Essay v2' }] };
    n.fail(true);
    expect((await h.sync()).errors).toEqual(['nope']);
    n.fail(false);
    await h.sync();
    expect(n.pages[0].properties.Name.title[0].plain_text).toBe('Essay v2');
    expect(n.pages).toHaveLength(2);
    vi.unstubAllGlobals();
  });
});
