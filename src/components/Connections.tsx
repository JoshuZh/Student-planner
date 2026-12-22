import { useEffect, useState, type FormEvent } from 'react';
import { useStore } from '../store';
import { useUI } from '../ui';
import { fmtTime, relDay } from '../lib/date';
import { allowVault, connectNotion, connectVault, disconnect, syncNow, useConnections, type Which } from '../lib/connect/connections';
import { listPages } from '../lib/connect/notion';
import { ROOT, supported } from '../lib/connect/obsidian';
import { Icon } from './Icon';

function useSync(which: Which) {
  const { getState, update } = useStore();
  const { toast } = useUI();
  const [busy, setBusy] = useState(false);
  const label = which === 'notion' ? 'Notion' : 'Obsidian';
  const run = async () => {
    setBusy(true);
    try {
      const r = await syncNow(which, getState, update);
      if (r) toast(r.errors.length ? `${label}: some items didn't sync` : `${label} synced: ${r.pushed} sent, ${r.pulled} received`);
    } catch (e) { toast(`Couldn't sync ${label}: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };
  return { busy, setBusy, run, toast };
}

function Connected({ which, children }: { which: Which; children?: React.ReactNode }) {
  const c = useConnections()[which]!;
  const { busy, run, toast } = useSync(which);
  const label = which === 'notion' ? 'Notion' : 'Obsidian';
  return (
    <div className="card">
      <div className="row">
        <b>{label}</b><span className="muted">{c.name}</span><span className="spacer" />
        <button className="btn" disabled={busy} onClick={run}><Icon name="sync" size={14} /> {busy ? 'Syncing…' : 'Sync'}</button>
        <button className="icon-btn" title="Disconnect" aria-label={`Disconnect ${label}`} onClick={async () => { await disconnect(which); toast(`Disconnected ${label}. Nothing was deleted.`); }}><Icon name="trash" /></button>
      </div>
      <div className="small muted" style={{ marginTop: 4 }}>{c.lastSync ? `Last synced ${relDay(new Date(c.lastSync))} ${fmtTime(new Date(c.lastSync))}` : 'Not synced yet'} · tasks and notes, both ways</div>
      {c.error && <div className="err" role="alert" style={{ marginTop: 4 }}>{c.error}</div>}
      {children}
    </div>
  );
}

export function NotionCard() {
  const conn = useConnections().notion;
  const { busy, setBusy, run } = useSync('notion');
  const [token, setToken] = useState('');
  const [pages, setPages] = useState<{ id: string; title: string }[] | null>(null);
  const [error, setError] = useState('');
  if (conn) return <Connected which="notion" />;

  const find = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const p = await listPages(token.trim());
      setPages(p);
      if (!p.length) setError('That token works, but it can’t see any pages yet. Do step 3, wait a few seconds, then try again.');
    } catch (x) { setError((x as Error).message); }
    finally { setBusy(false); }
  };
  const connect = async (page: { id: string; title: string }) => {
    setBusy(true); setError('');
    try { await connectNotion(token.trim(), page); setToken(''); await run(); }
    catch (x) { setError((x as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <div className="card">
      <b>Notion</b>
      <div className="small muted">Adds “Planner tasks” and “Planner notes” databases to a page you choose, and keeps them in step with the planner.</div>
      <ol className="small muted" style={{ paddingLeft: 18 }}>
        <li>Open the <a href="https://app.notion.com/developers/connections" target="_blank" rel="noreferrer">Notion developer portal</a> and create a new connection for your workspace.</li>
        <li>Copy the token from its Configuration tab.</li>
        <li>In Notion, open the page you want to use, then ••• → Add connections → your connection.</li>
      </ol>
      <form className="row" style={{ flexWrap: 'nowrap' }} onSubmit={find}>
        <input className="input" type="password" autoComplete="off" placeholder="Paste the token" aria-label="Notion token" value={token} onChange={(e) => { setToken(e.target.value); setPages(null); }} />
        <button className="btn primary" disabled={busy || !token.trim()}>{busy ? 'Working…' : 'Next'}</button>
      </form>
      {error && <div className="err" role="alert" style={{ marginTop: 6 }}>{error}</div>}
      {!!pages?.length && (
        <div style={{ marginTop: 10 }}>
          <div className="small muted" style={{ marginBottom: 4 }}>Which page should hold your planner?</div>
          <div style={{ maxHeight: 220, overflowY: 'auto' }}>{pages.map((p) => <button key={p.id} className="nav" disabled={busy} onClick={() => connect(p)}><Icon name="notes" />{p.title}</button>)}</div>
        </div>
      )}
      <div className="hint" style={{ margin: '8px 0 0' }}>The token stays in this browser and is left out of backups.</div>
    </div>
  );
}

export function ObsidianCard() {
  const conn = useConnections().obsidian;
  const { busy, run, toast } = useSync('obsidian');
  if (conn) {
    return (
      <Connected which="obsidian">
        {conn.needsPermission && (
          <div className="row small" style={{ marginTop: 8 }}>
            <span>Your browser needs your OK to open the vault again.</span>
            <button className="btn outline" onClick={async () => { if (await allowVault().catch(() => false)) await run(); else toast('Access to the vault was not given'); }}>Allow access</button>
          </div>
        )}
      </Connected>
    );
  }
  const choose = async () => {
    try {
      const dir = await window.showDirectoryPicker!({ id: 'vault', mode: 'readwrite' });
      await connectVault(dir);
      await run();
    } catch (e) { if ((e as DOMException).name !== 'AbortError') toast(`Couldn't open the vault: ${(e as Error).message}`); }
  };
  return (
    <div className="card">
      <b>Obsidian</b>
      <div className="small muted" style={{ marginBottom: 10 }}>Choose your vault folder. The planner keeps your tasks in “{ROOT}/Tasks.md” (works with the Tasks plugin) and your notes in “{ROOT}/Notes”, and only touches that {ROOT} folder.</div>
      {supported() ? <button className="btn primary" disabled={busy} onClick={choose}>{busy ? 'Working…' : 'Choose vault folder'}</button>
        : <div className="small">This browser can't open folders. Open the planner in Chrome or Edge to connect Obsidian.</div>}
    </div>
  );
}

/** Keeps both connections in step while the app is open: at start, every 15 minutes, and when you come back to the tab. */
export function useAutoSync() {
  const { getState, update } = useStore();
  useEffect(() => {
    let last = 0;
    const tick = () => {
      if (Date.now() - last < 60_000) return;
      last = Date.now();
      (['notion', 'obsidian'] as Which[]).forEach((w) => syncNow(w, getState, update).catch(() => {}));
    };
    tick();
    const i = setInterval(tick, 15 * 60_000);
    const onShow = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', onShow); };
  }, [getState, update]);
}
