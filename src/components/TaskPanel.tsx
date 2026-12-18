import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { useUI } from '../ui';
import { deleteTask, ensureCourse, patchTask } from '../actions';
import { fromInput, toInput } from '../lib/date';
import { uid } from '../lib/util';
import { Icon } from './Icon';
import type { Priority, Task } from '../types';

export function TaskPanel() {
  const { state, update } = useStore();
  const { openId, openTask, toast, pomo } = useUI();
  const t = state.tasks.find((x) => x.id === openId);
  const [newSub, setNewSub] = useState('');
  const [newCourse, setNewCourse] = useState<string | null>(null);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') openTask(null); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [openTask]);

  if (!t) return null;
  const set = (patch: Partial<Task>) => update((s) => patchTask(s, t.id, patch));
  const allDay = t.allDay ?? true;
  const focusMins = state.sessions.filter((s) => s.taskId === t.id).reduce((a, s) => a + s.minutes, 0);

  return (
    <aside className="panel" aria-label="Task details">
      <div className="panel-head">
        <button className="btn" onClick={() => { set({ done: !t.done, doneAt: t.done ? undefined : new Date().toISOString() }); }}>
          <Icon name="check" /> {t.done ? 'Completed' : 'Mark complete'}
        </button>
        <span className="spacer" />
        <button className="icon-btn" title="Focus on this" onClick={() => { pomo.setTask(t.id); location.hash = '/focus'; openTask(null); }}><Icon name="focus" /></button>
        <button className="icon-btn" title="Delete" onClick={() => { update((s) => deleteTask(s, t.id)); openTask(null); toast('Task deleted', true); }}><Icon name="trash" /></button>
        <button className="icon-btn" title="Close (Esc)" onClick={() => openTask(null)}><Icon name="x" /></button>
      </div>
      <div className="panel-body">
        <textarea className="panel-title" rows={1} value={t.title} onChange={(e) => set({ title: e.target.value.replace(/\n/g, '') })}
          ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }} aria-label="Title" />
        <div className="props">
          <span className="k">Due</span>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input className="input" type={allDay ? 'date' : 'datetime-local'} value={toInput(t.due, allDay)} onChange={(e) => set(fromInput(e.target.value))} />
            <button className="btn small" title="Toggle time" onClick={() => {
              if (!t.due) return set({ allDay: !allDay });
              const d = new Date(t.due); if (allDay) d.setHours(23, 59); else d.setHours(0, 0, 0, 0);
              set({ due: d.toISOString(), allDay: !allDay });
            }}><Icon name="clock" size={14} /></button>
          </div>
          <span className="k">Course</span>
          {newCourse === null ? (
            <select className="input" value={t.courseId ?? ''} onChange={(e) => e.target.value === '__new' ? setNewCourse('') : set({ courseId: e.target.value || undefined })}>
              <option value="">No course</option>
              {state.courses.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              <option value="__new">+ New course…</option>
            </select>
          ) : (
            <input className="input" autoFocus placeholder="Course name, Enter to save" value={newCourse} onChange={(e) => setNewCourse(e.target.value)}
              onBlur={() => setNewCourse(null)}
              onKeyDown={(e) => { if (e.key === 'Enter' && newCourse.trim()) { update((s) => { const [s2, id] = ensureCourse(s, newCourse.trim()); return patchTask(s2, t.id, { courseId: id }); }); setNewCourse(null); } }} />
          )}
          <span className="k">Priority</span>
          <select className="input" value={t.priority} onChange={(e) => set({ priority: Number(e.target.value) as Priority })}>
            <option value={1}>P1 · Urgent</option><option value={2}>P2 · High</option><option value={3}>P3 · Medium</option><option value={4}>P4 · None</option>
          </select>
          {focusMins > 0 && <><span className="k">Focused</span><span>{focusMins} min</span></>}
          {t.source?.url && <><span className="k">Source</span><a href={t.source.url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>Open in LMS ↗</a></>}
        </div>

        <h2>Subtasks <span className="n">{t.subtasks.filter((s) => s.done).length}/{t.subtasks.length}</span></h2>
        {t.subtasks.map((s) => (
          <div className="sub-row" key={s.id}>
            <button className={'check' + (s.done ? ' on' : '')} aria-label="Toggle subtask" onClick={() => set({ subtasks: t.subtasks.map((x) => x.id === s.id ? { ...x, done: !x.done } : x) })}>
              <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke={s.done ? '#fff' : 'currentColor'} strokeWidth="4"><path d="M5 12l5 5L20 7" /></svg>
            </button>
            <input className="ghost-input" value={s.title} style={s.done ? { textDecoration: 'line-through', color: 'var(--faint)' } : {}}
              onChange={(e) => set({ subtasks: t.subtasks.map((x) => x.id === s.id ? { ...x, title: e.target.value } : x) })}
              onKeyDown={(e) => { if (e.key === 'Backspace' && !s.title) set({ subtasks: t.subtasks.filter((x) => x.id !== s.id) }); }} />
          </div>
        ))}
        <div className="sub-row">
          <span className="faint" style={{ width: 15 }}><Icon name="plus" size={14} /></span>
          <input className="ghost-input" placeholder="Add subtask" value={newSub} onChange={(e) => setNewSub(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && newSub.trim()) { set({ subtasks: [...t.subtasks, { id: uid(), title: newSub.trim(), done: false }] }); setNewSub(''); } }} />
        </div>

        <h2>Notes</h2>
        <textarea className="input" style={{ border: 0, padding: 0, minHeight: 160 }} placeholder="Add details, links, rubric notes…" value={t.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} />
      </div>
    </aside>
  );
}
