import { dueToField } from './merge';
import type { Fields, ItemType, Link, RemoteItem } from './merge';
import type { Adapter } from './sync';

export interface NotionTarget { token: string; tasks: string; notes: string }

class NotionError extends Error { fatal: boolean; constructor(msg: string, fatal: boolean) { super(msg); this.fatal = fatal; } }

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function notion(token: string, method: string, path: string, body?: Json): Promise<Json> {
  for (let tries = 0; ; tries++) {
    const res = await fetch(`/api/notion/v1/${path}`, { method, headers: { 'x-notion-token': token, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).catch(() => null);
    if (!res) throw new NotionError('Could not reach the planner server', true);
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status === 529) && tries < 4) {
      await new Promise((r) => setTimeout(r, 1000 * Math.min(30, Number(res.headers.get('retry-after')) || 2)));
      continue;
    }
    const text = await res.text();
    let msg = text.slice(0, 200);
    try { msg = JSON.parse(text).message ?? msg; } catch { /* plain text */ }
    if (res.status === 401) msg = 'Notion did not accept the token';
    throw new NotionError(msg || `Notion returned ${res.status}`, res.status === 401 || res.status === 429 || res.status >= 500);
  }
}

const plain = (rich: Json[] | undefined) => (rich ?? []).map((t) => t.plain_text ?? t.text?.content ?? '').join('');
const rich = (s: string) => {
  const out = [];
  for (let i = 0; i < s.length; i += 2000) out.push({ type: 'text', text: { content: s.slice(i, i + 2000) } });
  return out;
};
const select = (s: string) => ({ select: s ? { name: s.replace(/,/g, ' ').slice(0, 100) } : null });
const pageTitle = (p: Json) => plain((Object.values(p.properties ?? {}) as Json[]).find((x) => x.type === 'title')?.title);
const sameId = (a?: string, b?: string) => !!a && !!b && a.replace(/-/g, '') === b.replace(/-/g, '');

/** Pages the integration can see and that can hold the planner's databases. */
export async function listPages(token: string): Promise<{ id: string; title: string }[]> {
  const r = await notion(token, 'POST', 'search', { filter: { property: 'object', value: 'page' }, sort: { timestamp: 'last_edited_time', direction: 'descending' }, page_size: 100 });
  return (r.results as Json[]).filter((p) => !p.in_trash && !['data_source_id', 'database_id'].includes(p.parent?.type)).map((p) => ({ id: p.id, title: pageTitle(p) || 'Untitled' }));
}

const SCHEMA: Record<ItemType, { title: string; properties: Json }> = {
  task: {
    title: 'Planner tasks',
    properties: {
      Name: { title: {} }, Done: { checkbox: {} }, Due: { date: {} },
      Priority: { select: { options: [{ name: 'P1', color: 'red' }, { name: 'P2', color: 'orange' }, { name: 'P3', color: 'blue' }, { name: 'P4', color: 'gray' }] } },
      Course: { select: {} }, 'Planner ID': { rich_text: {} },
    },
  },
  note: { title: 'Planner notes', properties: { Name: { title: {} }, Course: { select: {} }, 'Planner ID': { rich_text: {} } } },
};

/** Find the planner's two databases under a page, or create them. */
export async function setUp(token: string, pageId: string): Promise<NotionTarget> {
  const found = await notion(token, 'POST', 'search', { query: 'Planner', filter: { property: 'object', value: 'data_source' }, page_size: 100 });
  const ensure = async (type: ItemType) => {
    const { title, properties } = SCHEMA[type];
    const old = (found.results as Json[]).find((d) => !d.in_trash && plain(d.title) === title && sameId(d.database_parent?.page_id, pageId));
    if (old) return old.id as string;
    const db = await notion(token, 'POST', 'databases', { parent: { type: 'page_id', page_id: pageId }, title: rich(title), is_inline: false, initial_data_source: { properties } });
    return db.data_sources[0].id as string;
  };
  return { token, tasks: await ensure('task'), notes: await ensure('note') };
}

/** Characters with a meaning in Notion's Markdown that students type as plain text ("$5", "a < b"). */
export function toNotionMd(body: string): string {
  let fence = false;
  return body.split('\n').map((line) => {
    if (/^\s*```/.test(line)) { fence = !fence; return line; }
    if (fence) return line;
    return line.trim() ? line.replace(/[$<>{}]/g, (c, i: number) => (c === '>' && !line.slice(0, i).trim() ? c : '\\' + c)) : '<empty-block/>';
  }).join('\n');
}
export function fromNotionMd(md: string): string {
  let fence = false;
  return md.split('\n').map((line) => {
    if (/^\s*```/.test(line)) { fence = !fence; return line; }
    if (fence) return line;
    return line.trim() === '<empty-block/>' ? '' : line.replace(/<br\s*\/?>/g, '\n').replace(/\\([\\*~`$[\]<>{}|^])/g, '$1');
  }).join('\n').trimEnd();
}

export function properties(type: ItemType, d: Fields, localId?: string): Json {
  const p: Json = {};
  if ('title' in d) p.Name = { title: rich(d.title) };
  if ('course' in d) p.Course = select(d.course);
  if (type === 'task') {
    if ('done' in d) p.Done = { checkbox: d.done === 'yes' };
    if ('due' in d) p.Due = { date: d.due ? { start: d.due.length > 10 ? d.due.replace(/Z$/, ':00Z') : d.due } : null };
    if ('priority' in d) p.Priority = select(`P${d.priority}`);
  }
  if (localId) p['Planner ID'] = { rich_text: rich(localId) };
  return p;
}

export function fromPage(type: ItemType, page: Json): RemoteItem {
  const p = page.properties ?? {};
  const data: Fields = { title: pageTitle(page), course: p.Course?.select?.name ?? '' };
  if (type === 'task') {
    const start: string | undefined = p.Due?.date?.start;
    data.done = p.Done?.checkbox ? 'yes' : '';
    data.due = !start ? '' : start.length <= 10 ? start : dueToField(start, false);
    data.priority = p.Priority?.select?.name?.match(/^P([1-4])$/)?.[1] ?? '4';
  }
  return { key: page.id, localId: plain(p['Planner ID']?.rich_text) || undefined, data };
}

export function notionAdapter(t: NotionTarget): Adapter {
  const source = (type: ItemType) => (type === 'task' ? t.tasks : t.notes);
  // Pages with content the API can't return in full: never overwrite their text.
  const partial = new Set<string>();

  const readBody = async (id: string) => {
    const r = await notion(t.token, 'GET', `pages/${id}/markdown`);
    if (r.truncated || r.unknown_block_ids?.length) partial.add(id);
    return fromNotionMd(r.markdown ?? '');
  };

  return {
    async read(type, links: Link[]) {
      const out: RemoteItem[] = [];
      const byKey = new Map(links.map((l) => [l.key, l]));
      let cursor: string | undefined;
      do {
        const r = await notion(t.token, 'POST', `data_sources/${source(type)}/query`, { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
        for (const page of r.results as Json[]) {
          if (page.in_trash || page.object !== 'page') continue;
          const item = fromPage(type, page);
          if (type === 'task') { if (item.data.title || item.localId) out.push(item); continue; }
          const seen = byKey.get(page.id)?.seen;
          // Notion rounds edit times to the minute, so leave some slack.
          if (seen && Date.parse(page.last_edited_time) < Date.parse(seen) - 120_000) item.sameBody = true;
          else item.data.body = await readBody(page.id);
          if (item.data.title || item.data.body || item.localId) out.push(item);
        }
        cursor = r.has_more ? r.next_cursor : undefined;
      } while (cursor);
      return out;
    },
    async create(type, localId, data) {
      const page = await notion(t.token, 'POST', 'pages', {
        parent: { type: 'data_source_id', data_source_id: source(type) }, properties: properties(type, data, localId),
        ...(data.body?.trim() ? { markdown: toNotionMd(data.body) } : {}),
      });
      const item = fromPage(type, page);
      if (type === 'note') item.data.body = data.body?.trim() ? await readBody(page.id) : '';
      return item;
    },
    async push(type, key, changed, data) {
      const props = Object.fromEntries(changed.filter((k) => k !== 'body').map((k) => [k, data[k] ?? '']));
      let body: string | undefined;
      if (changed.includes('body')) {
        // The page may not have been read this time, so check that all of it is readable before replacing it.
        await readBody(key);
        if (partial.has(key)) throw new Error(`“${data.title || 'Untitled'}” has content in Notion the planner can't read, so its text was not changed there`);
        const r = await notion(t.token, 'PATCH', `pages/${key}/markdown`, { type: 'replace_content', replace_content: { new_str: toNotionMd(data.body) } });
        body = fromNotionMd(r.markdown ?? '');
      }
      const page = Object.keys(props).length ? await notion(t.token, 'PATCH', `pages/${key}`, { properties: properties(type, props) }) : await notion(t.token, 'GET', `pages/${key}`);
      const item = fromPage(type, page);
      if (type === 'note') { if (body === undefined) item.sameBody = true; else item.data.body = body; }
      return item;
    },
    async adopt(type, item, localId) {
      if (item.localId !== localId) await notion(t.token, 'PATCH', `pages/${item.key}`, { properties: properties(type, {}, localId) });
      return item;
    },
  };
}
