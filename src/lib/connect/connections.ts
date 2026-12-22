import { useSyncExternalStore } from 'react';
import type { State } from '../../types';
import type { Link } from './merge';
import { notionAdapter, setUp, type NotionTarget } from './notion';
import { forgetVault, loadVault, obsidianAdapter, saveVault, vaultFiles, type VaultDir } from './obsidian';
import { runSync, type Adapter, type SyncResult } from './sync';

// Kept apart from the planner's own data so the Notion token never ends up in a backup file and undo can't rewind a sync.
interface Status { name: string; lastSync?: string; error?: string; links: Link[] }
export interface Connections { notion?: Status & { target: NotionTarget; pageId: string }; obsidian?: Status & { needsPermission?: boolean } }
export type Which = keyof Connections;

const KEY = 'student-planner:connections';
const read = (): Connections => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') as Connections; } catch { return {}; } };
let current: Connections = typeof localStorage === 'undefined' ? {} : read();
const listeners = new Set<() => void>();
const set = (c: Connections) => { current = c; localStorage.setItem(KEY, JSON.stringify(c)); listeners.forEach((l) => l()); };
const patch = (w: Which, p: object) => { if (current[w]) set({ ...current, [w]: { ...current[w], ...p } }); };
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY) { current = read(); listeners.forEach((l) => l()); } });

export const useConnections = () => useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => current);

export async function connectNotion(token: string, page: { id: string; title: string }) {
  const target = await setUp(token, page.id);
  const same = current.notion?.target.tasks === target.tasks;
  set({ ...current, notion: { name: page.title, pageId: page.id, target, links: same ? current.notion!.links : [] } });
}

export async function connectVault(dir: VaultDir) {
  await saveVault(dir);
  set({ ...current, obsidian: { name: dir.name, links: [] } });
}

export async function allowVault(): Promise<boolean> {
  const dir = await loadVault();
  const ok = (await dir?.requestPermission({ mode: 'readwrite' })) === 'granted';
  if (ok) patch('obsidian', { needsPermission: false, error: undefined });
  return ok;
}

export async function disconnect(w: Which) {
  const { [w]: _gone, ...rest } = current;
  set(rest);
  if (w === 'obsidian') await forgetVault().catch(() => {});
}

async function adapterFor(w: Which): Promise<Adapter | undefined> {
  if (w === 'notion') return current.notion && notionAdapter(current.notion.target);
  const dir = await loadVault();
  if (!dir) throw new Error('The vault folder was forgotten by the browser. Choose it again.');
  if ((await dir.queryPermission({ mode: 'readwrite' })) !== 'granted') { patch('obsidian', { needsPermission: true }); return undefined; }
  return obsidianAdapter(vaultFiles(dir));
}

/** Sync one connection. Resolves to undefined when there is nothing to do, or another tab is already syncing. */
export async function syncNow(w: Which, getState: () => State, update: (fn: (s: State) => State) => void): Promise<SyncResult | undefined> {
  return navigator.locks.request(`planner-sync-${w}`, { ifAvailable: true }, async (lock) => {
    if (!lock || !current[w]) return undefined;
    try {
      const adapter = await adapterFor(w);
      if (!adapter) return undefined;
      const r = await runSync(adapter, getState, update, current[w]!.links, (links) => patch(w, { links }));
      patch(w, { lastSync: new Date().toISOString(), error: r.errors.length ? `${r.errors.length} ${r.errors.length === 1 ? 'item' : 'items'} not synced: ${r.errors[0]}` : undefined, needsPermission: false });
      return r;
    } catch (e) {
      patch(w, { error: (e as Error).message });
      throw e;
    }
  });
}
