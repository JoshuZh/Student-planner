import { useState } from 'react';
import { useStore } from '../store';
import { useUI } from '../ui';
import { NotionCard, ObsidianCard } from '../components/Connections';
import { Icon } from '../components/Icon';
import { fetchFeed, mergeFeed, removeFeed } from '../lib/sync';
import { parseIcs } from '../lib/ics';
import { relDay, fmtTime } from '../lib/date';
import { pickColor, uid } from '../lib/util';
import type { Feed, FeedKind, ImportMode, State } from '../types';

export const KINDS: Record<FeedKind, { label: string; how: string[]; mode: ImportMode }> = {
  canvas: { label: 'Canvas', mode: 'assignments', how: ['Open Canvas and go to Calendar.', 'Click “Calendar Feed” at the bottom right of the sidebar.', 'Copy the link and paste it below.'] },
  moodle: { label: 'Moodle', mode: 'assignments', how: ['Open Moodle → Calendar → “Import or export calendars” → Export calendar.', 'Choose “All courses” events and “Recent and next 60 days”.', 'Click “Get calendar URL”, copy it and paste below.'] },
  outlook: { label: 'Outlook', mode: 'none', how: ['Open Outlook on the web → Settings → Calendar → Shared calendars.', 'Under “Publish a calendar”, pick your calendar and “Can view all details”, then Publish.', 'Copy the ICS link and paste below.'] },
  teams: { label: 'Teams', mode: 'none', how: ['Teams meetings and class schedules live in your Outlook calendar.', 'Publish that calendar from Outlook (Settings → Calendar → Shared calendars → Publish) and paste the ICS link below.', 'Teams assignments also post to your Outlook calendar when your school enables it.'] },
  timetable: { label: 'Uni timetable', mode: 'none', how: ['Open your university’s timetable site (Allocate+, MyTimetable, Syllabus Plus and similar).', 'Look for “Subscribe”, “Export” or “Calendar link” and copy the iCal / .ics link.', 'Paste it below. Your courses are created and your Timetable fills in.'] },
  other: { label: 'Other (.ics)', mode: 'none', how: ['Paste any iCal / webcal link: Google Calendar secret address, timetable apps, etc.'] },
};

export async function syncFeed(feed: Feed, update: (fn: (s: State) => State) => void) {
  try {
    const text = await fetchFeed(feed.url);
    const evs = parseIcs(text);
    update((s) => mergeFeed(s, feed, evs));
    return evs.length;
  } catch (e) {
    const msg = (e as Error).message;
    update((s) => ({ ...s, feeds: s.feeds.map((f) => (f.id === feed.id ? { ...f, error: msg } : f)) }));
    throw e;
  }
}

export function Integrations() {
  const { state, update } = useStore();
  const { toast } = useUI();
  const [kind, setKind] = useState<FeedKind>('canvas');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const add = async () => {
    if (!/^(https?|webcals?):\/\//i.test(url.trim())) return toast('Paste a full link starting with https:// or webcal://');
    const feed: Feed = { id: uid(), name: KINDS[kind].label, url: url.trim(), kind, color: pickColor(state.feeds.length + 4), importMode: KINDS[kind].mode };
    update((s) => ({ ...s, feeds: [...s.feeds, feed] }));
    setUrl('');
    await run(feed);
  };

  const run = async (feed: Feed) => {
    setBusy(feed.id);
    try { const n = await syncFeed(feed, update); toast(`Synced ${feed.name}: ${n} items`); }
    catch (e) { toast(`Couldn't sync ${feed.name}: ${(e as Error).message}`); }
    finally { setBusy(null); }
  };

  const upload = async (file: File) => {
    const text = await file.text();
    if (!text.includes('BEGIN:VCALENDAR')) return toast('That file is not an .ics calendar');
    const feed: Feed = { id: uid(), name: file.name.replace(/\.ics$/i, ''), url: `file:${file.name}`, kind: 'other', color: pickColor(state.feeds.length + 4), importMode: 'assignments' };
    const evs = parseIcs(text);
    update((s) => mergeFeed({ ...s, feeds: [...s.feeds, feed] }, feed, evs));
    toast(`Imported ${evs.length} items from ${file.name}`);
  };

  const setFeed = (id: string, patch: Partial<Feed>) => update((s) => ({ ...s, feeds: s.feeds.map((f) => (f.id === id ? { ...f, ...patch } : f)) }));

  return (
    <div className="page">
      <h1>Integrations</h1>
      <div className="sub">Connect Canvas, Moodle, Outlook, Teams or your uni timetable with their calendar links: assignments become tasks, and classes fill your calendar and timetable. Notion and Obsidian sync your tasks and notes.</div>

      <h2>Notes and tasks</h2>
      <NotionCard />
      <ObsidianCard />

      <h2>Connected calendars</h2>
      {!state.feeds.length && <div className="small faint" style={{ padding: 6 }}>Nothing connected yet.</div>}
      {state.feeds.map((f) => (
        <div key={f.id} className="card">
          <div className="row">
            <span className="dot" style={{ background: f.color }} />
            <input className="ghost-input" style={{ fontWeight: 600, width: 'auto', flex: 1 }} value={f.name} onChange={(e) => setFeed(f.id, { name: e.target.value })} aria-label="Feed name" />
            <span className="badge">{KINDS[f.kind].label}</span>
            {!f.url.startsWith('file:') && <button className="btn" disabled={busy === f.id} onClick={() => run(f)}><Icon name="sync" size={14} /> {busy === f.id ? 'Syncing…' : 'Sync'}</button>}
            <button className="icon-btn" title="Disconnect" onClick={() => { update((s) => removeFeed(s, f.id)); toast(`Disconnected ${f.name}`, true); }}><Icon name="trash" /></button>
          </div>
          <div className="row small muted" style={{ marginTop: 6 }}>
            <span>{f.lastSync ? `Last synced ${relDay(new Date(f.lastSync))} ${fmtTime(new Date(f.lastSync))}` : 'Never synced'}</span>
            <span>·</span>
            <label className="row" style={{ gap: 4 }}>Make tasks from
              <select value={f.importMode} onChange={(e) => setFeed(f.id, { importMode: e.target.value as ImportMode })} style={{ border: 0, background: 'transparent', color: 'var(--text)' }}>
                <option value="assignments">assignments only</option><option value="all">every event</option><option value="none">nothing (calendar only)</option>
              </select>
            </label>
          </div>
          {f.error && <div className="err" style={{ marginTop: 4 }}>{f.error}</div>}
        </div>
      ))}

      <h2>Add a calendar link</h2>
      <div className="seg" style={{ margin: '6px 0 12px', flexWrap: 'wrap' }}>
        {(Object.keys(KINDS) as FeedKind[]).map((k) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{KINDS[k].label}</button>)}
      </div>
      <ol className="small muted" style={{ paddingLeft: 18, marginTop: 0 }}>{KINDS[kind].how.map((h) => <li key={h}>{h}</li>)}</ol>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <input className="input" placeholder="https://…/calendar.ics or webcal://…" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn primary" onClick={add} disabled={!url.trim()}>Connect</button>
      </div>
      <div className="hint" style={{ marginTop: 8 }}>
        Or <label style={{ color: 'var(--accent)', cursor: 'pointer' }}>import an .ics file<input type="file" accept=".ics,text/calendar" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></label> you downloaded.
        Feeds re-sync automatically every hour while the app is open.
      </div>
    </div>
  );
}
