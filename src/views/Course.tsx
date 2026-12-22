import { useState } from 'react';
import { useStore } from '../store';
import { useUI } from '../ui';
import { AllTasks } from './Lists';
import { NoteGrid } from './Notes';
import { Section } from '../components/Tasks';
import { Icon } from '../components/Icon';
import { gradeSummary } from '../lib/grades';
import { PALETTE, cx, uid } from '../lib/util';
import type { GradeItem } from '../types';

type Tab = 'tasks' | 'notes' | 'grades';

export function CourseView({ id, go }: { id: string; go: (r: string) => void }) {
  const { state, update } = useStore();
  const { toast } = useUI();
  const [tab, setTab] = useState<Tab>('tasks');
  const c = state.courses.find((x) => x.id === id);
  if (!c) return <div className="page"><div className="empty">Course not found.</div></div>;
  const setC = (patch: Partial<typeof c>) => update((s) => ({ ...s, courses: s.courses.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const open = state.tasks.filter((t) => t.courseId === id && !t.done).length;

  return (
    <div className="page">
      <div className="row" style={{ gap: 4 }}>
        {PALETTE.map((p) => (
          <button key={p} aria-label={`Colour ${p}`} onClick={() => setC({ color: p })} style={{ width: 14, height: 14, borderRadius: 4, background: p, outline: p === c.color ? '2px solid var(--text)' : 'none', outlineOffset: 1 }} />
        ))}
        <span className="spacer" />
        <button className="btn small" onClick={() => {
          update((s) => ({ ...s, courses: s.courses.filter((x) => x.id !== id), tasks: s.tasks.map((t) => (t.courseId === id ? { ...t, courseId: undefined } : t)), grades: s.grades.filter((g) => g.courseId !== id), classes: s.classes.filter((k) => k.courseId !== id), offers: Object.fromEntries(Object.entries(s.offers).filter(([k]) => k !== id)) }));
          go('today'); toast(`Deleted ${c.name}`, true);
        }}><Icon name="trash" size={14} /> Delete course</button>
      </div>
      <input className="ghost-input" style={{ fontSize: 32, fontWeight: 700, margin: '8px 0 2px' }} value={c.name} onChange={(e) => setC({ name: e.target.value })} aria-label="Course name" />
      <div className="sub">{open} open task{open === 1 ? '' : 's'}</div>
      <div className="seg" style={{ marginBottom: 8 }}>
        {(['tasks', 'notes', 'grades'] as Tab[]).map((t) => <button key={t} className={cx(tab === t && 'on')} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
      </div>
      {tab === 'tasks' && <AllTasks courseId={id} />}
      {tab === 'notes' && <div style={{ marginTop: 16 }}><NoteGrid courseId={id} go={go} /></div>}
      {tab === 'grades' && <Grades courseId={id} />}
    </div>
  );
}

function Grades({ courseId }: { courseId: string }) {
  const { state, update } = useStore();
  const [target, setTarget] = useState(75);
  const items = state.grades.filter((g) => g.courseId === courseId);
  const s = gradeSummary(items, target);
  const set = (gid: string, patch: Partial<GradeItem>) => update((st) => ({ ...st, grades: st.grades.map((g) => (g.id === gid ? { ...g, ...patch } : g)) }));
  const num = (v: string) => (v === '' ? undefined : Number(v));

  return (
    <>
      <div className="stats" style={{ marginTop: 16 }}>
        <div className="stat"><div className="v">{s.current !== undefined ? s.current.toFixed(1) + '%' : '–'}</div><div className="l">Current average</div></div>
        <div className="stat"><div className="v">{s.earned.toFixed(1)}<span className="small muted"> / {s.gradedWeight}</span></div><div className="l">Points banked</div></div>
        <div className="stat">
          <div className="v" style={{ color: s.needed !== undefined && s.needed > 100 ? 'var(--danger)' : undefined }}>{s.needed !== undefined ? Math.max(0, s.needed).toFixed(1) + '%' : '–'}</div>
          <div className="l" style={{ whiteSpace: "nowrap" }}>Needed on the rest for <input type="number" value={target} onChange={(e) => setTarget(Number(e.target.value))} style={{ width: 34, border: 0, borderBottom: '1px solid var(--border)', background: 'transparent' }} aria-label="Target grade" />%</div>
        </div>
      </div>
      <Section title="Assessments" count={items.length} action={s.totalWeight !== 100 && items.length ? <span className="small faint">Weights add up to {s.totalWeight}%</span> : undefined}>
        <table className="tbl">
          <thead><tr><th>Assessment</th><th style={{ width: 90 }}>Weight %</th><th style={{ width: 90 }}>Score %</th><th style={{ width: 32 }} /></tr></thead>
          <tbody>
            {items.map((g) => (
              <tr key={g.id}>
                <td><input value={g.name} placeholder="Name" onChange={(e) => set(g.id, { name: e.target.value })} /></td>
                <td><input type="number" value={g.weight} onChange={(e) => set(g.id, { weight: Number(e.target.value) || 0 })} /></td>
                <td><input type="number" value={g.score ?? ''} placeholder="–" onChange={(e) => set(g.id, { score: num(e.target.value) })} /></td>
                <td><button className="icon-btn" aria-label="Remove" onClick={() => update((st) => ({ ...st, grades: st.grades.filter((x) => x.id !== g.id) }))}><Icon name="x" size={14} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="btn" style={{ marginTop: 6 }} onClick={() => update((st) => ({ ...st, grades: [...st.grades, { id: uid(), courseId, name: '', weight: 10 }] }))}><Icon name="plus" /> Add assessment</button>
      </Section>
    </>
  );
}
