import { useStore } from '../store';
import { uid } from '../lib/util';
import { relDay } from '../lib/date';
import { Icon } from '../components/Icon';
import type { Note } from '../types';

export function newNote(courseId?: string): Note {
  return { id: uid(), title: '', body: '', courseId, updatedAt: new Date().toISOString() };
}

export function NoteGrid({ courseId, go }: { courseId?: string; go: (r: string) => void }) {
  const { state, update } = useStore();
  const notes = state.notes.filter((n) => !courseId || n.courseId === courseId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const create = () => { const n = newNote(courseId); update((s) => ({ ...s, notes: [...s.notes, n] })); go(`notes/${n.id}`); };
  return (
    <div className="grid2">
      {notes.map((n) => {
        const c = state.courses.find((x) => x.id === n.courseId);
        return (
          <div key={n.id} className="note-card" onClick={() => go(`notes/${n.id}`)}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>{n.title || 'Untitled'}</div>
            <div className="b">{n.body || 'Empty note'}</div>
            <div className="meta" style={{ marginTop: 8 }}>
              <span>{relDay(new Date(n.updatedAt))}</span>
              {c && !courseId && <span><span className="dot" style={{ background: c.color }} />{c.name}</span>}
            </div>
          </div>
        );
      })}
      <button className="note-card muted" style={{ display: 'grid', placeItems: 'center', textAlign: 'center' }} onClick={create}>
        <span><Icon name="plus" /> New note</span>
      </button>
    </div>
  );
}

export function Notes({ go }: { go: (r: string) => void }) {
  return (
    <div className="page">
      <h1>Notes</h1>
      <div className="sub">Quick notes, lecture summaries and ideas. Saved automatically.</div>
      <NoteGrid go={go} />
    </div>
  );
}

export function NoteEditor({ id, go }: { id: string; go: (r: string) => void }) {
  const { state, update } = useStore();
  const n = state.notes.find((x) => x.id === id);
  if (!n) return <div className="page"><div className="empty">Note not found.</div></div>;
  const set = (patch: Partial<Note>) => update((s) => ({ ...s, notes: s.notes.map((x) => (x.id === id ? { ...x, ...patch, updatedAt: new Date().toISOString() } : x)) }));
  return (
    <div className="page">
      <div className="row" style={{ marginBottom: 8 }}>
        <button className="btn" onClick={() => go(n.courseId ? `course/${n.courseId}` : 'notes')}><Icon name="left" /> Back</button>
        <span className="spacer" />
        <select className="input" style={{ width: 'auto' }} value={n.courseId ?? ''} onChange={(e) => set({ courseId: e.target.value || undefined })} aria-label="Course">
          <option value="">No course</option>
          {state.courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button className="icon-btn" title="Delete note" onClick={() => { update((s) => ({ ...s, notes: s.notes.filter((x) => x.id !== id) })); go('notes'); }}><Icon name="trash" /></button>
      </div>
      <input className="ghost-input" style={{ fontSize: 32, fontWeight: 700, margin: '8px 0 12px' }} placeholder="Untitled" value={n.title} autoFocus={!n.title} onChange={(e) => set({ title: e.target.value })} />
      <textarea className="ghost-input" style={{ minHeight: '60vh', resize: 'none', fontSize: 15, lineHeight: 1.7 }} placeholder="Start writing…" value={n.body} onChange={(e) => set({ body: e.target.value })} />
    </div>
  );
}
