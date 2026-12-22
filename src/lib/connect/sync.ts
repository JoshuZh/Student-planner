import type { State } from '../../types';
import { uid } from '../util';
import { applyPlan, localNotes, localTasks, planSync, snapshot, type Fields, type ItemType, type Link, type RemoteItem } from './merge';

export interface Adapter {
  read(type: ItemType, links: Link[]): Promise<RemoteItem[]>;
  create(type: ItemType, localId: string, data: Fields): Promise<RemoteItem>;
  push(type: ItemType, key: string, changed: string[], data: Fields): Promise<RemoteItem>;
  /** Mark an item that came from the other side with the planner's id. */
  adopt(type: ItemType, item: RemoteItem, localId: string): Promise<RemoteItem>;
}

export interface SyncResult { pulled: number; pushed: number; links: Link[]; errors: string[] }

/** One full two-way sync. One failing item doesn't stop the rest. */
export async function runSync(adapter: Adapter, getState: () => State, update: (fn: (s: State) => State) => void, oldLinks: Link[], saveLinks: (l: Link[]) => void): Promise<SyncResult> {
  const result: SyncResult = { pulled: 0, pushed: 0, links: oldLinks, errors: [] };
  const save = (type: ItemType, links: Link[]) => { result.links = [...result.links.filter((l) => l.type !== type), ...links]; saveLinks(result.links); };

  for (const type of ['task', 'note'] as ItemType[]) {
    const started = new Date().toISOString();
    const remote = await adapter.read(type, result.links);
    const before = getState();
    const plan = planSync(type, type === 'task' ? localTasks(before) : localNotes(before), remote, result.links);
    const previous = new Map(result.links.filter((l) => l.type === type).map((l) => [l.localId, l]));
    const links = new Map(plan.links.map((l) => [l.localId, l.gone ? l : { ...l, seen: started }]));
    const attempt = async (fn: () => Promise<void>) => {
      try { await fn(); } catch (e) { if ((e as { fatal?: boolean }).fatal) throw e; result.errors.push((e as Error).message); }
    };

    try {
      for (const p of plan.push) {
        const ok = result.errors.length;
        await attempt(async () => {
          const r = await adapter.push(type, p.key, p.changed, p.data);
          const link = links.get(p.localId)!;
          links.set(p.localId, { ...link, key: r.key, remote: r.sameBody ? { ...snapshot(r.data), body: link.remote.body } : snapshot(r.data) });
          result.pushed++;
        });
        if (result.errors.length > ok) {
          // Not written: remember the old planner values for these fields so the next sync tries again.
          const link = links.get(p.localId)!, old = previous.get(p.localId)?.local ?? link.remote;
          links.set(p.localId, { ...link, local: { ...link.local, ...Object.fromEntries(p.changed.map((k) => [k, old[k] ?? ''])) } });
        }
      }
      for (const c of plan.create) {
        await attempt(async () => {
          const r = await adapter.create(type, c.localId, c.data);
          links.set(c.localId, { type, localId: c.localId, key: r.key, local: snapshot(c.data), remote: snapshot(r.data), seen: started });
          result.pushed++;
        });
      }
      const add: { id: string; data: Fields }[] = [];
      for (const item of plan.addLocal) {
        await attempt(async () => {
          const id = item.localId ?? uid();
          const r = await adapter.adopt(type, item, id);
          add.push({ id, data: item.data });
          links.set(id, { type, localId: id, key: r.key, local: snapshot(item.data), remote: snapshot(r.data), seen: started });
        });
      }
      result.pulled += plan.pull.length + add.length + plan.copies.length;
      if (plan.pull.length || add.length || plan.copies.length) update((s) => applyPlan(s, type, { pull: plan.pull, copies: plan.copies, add }, before));
    } finally {
      save(type, [...links.values()]);
    }
  }
  return result;
}
