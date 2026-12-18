import { useMemo, useState, type KeyboardEvent } from 'react';
import { useStore } from '../store';
import { useUI } from '../ui';
import { addTask, sortTasks, toggleTask } from '../actions';
import { parseQuickAdd } from '../lib/quickadd';
import { daysBetween, fmtDue } from '../lib/date';
import { cx } from '../lib/util';
import { Icon } from './Icon';
import type { Task } from '../types';

const PCOLOR = ['', 'var(--p1)', 'var(--p2)', 'var(--p3)', 'var(--p4)'];

export function QuickAdd({ courseId, defaultDue, placeholder, autoFocus }: { courseId?: string; defaultDue?: Date; placeholder?: string; autoFocus?: boolean }) {
  const { state, update } = useStore();
  const { toast } = useUI();
  const [text, setText] = useState('');
  const p = useMemo(() => parseQuickAdd(text), [text]);
  const course = p.course && state.courses.find((c) => c.name.toLowerCase().startsWith(p.course!.toLowerCase()));

  const submit = () => {
    if (!p.title.trim()) return;
    const parsed = { ...p };
    if (!parsed.due && defaultDue) { parsed.due = defaultDue; parsed.allDay = true; }
    update((s) => addTask(s, parsed, courseId && !p.course ? { courseId } : {}));
    setText('');
    toast(`Added “${p.title}”`, true);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') submit();
    if (e.key === 'Escape') { setText(''); e.currentTarget.blur(); }
  };

  return (
    <>
      <div className="quick">
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <span className="faint"><Icon name="plus" /></span>
          <input id="quick-add" className="ghost-input" value={text} autoFocus={autoFocus} onChange={(e) => setText(e.target.value)} onKeyDown={onKey}
            placeholder={placeholder ?? 'Add a task… e.g. “Essay draft fri 5pm #HIST !1”'} aria-label="Add a task" />
          {text && <button className="btn primary" onClick={submit}>Add</button>}
        </div>
        {text && (p.due || p.course || p.priority < 4) && (
          <div className="chips">
            {p.due && <span className="chip accent"><Icon name="calendar" size={12} /> {fmtDue(p.due.toISOString(), p.allDay)}</span>}
            {p.course && <span className="chip"><span className="dot" style={{ background: course ? course.color : 'var(--faint)' }} /> {course ? course.name : `New: ${p.course}`}</span>}
            {p.priority < 4 && <span className="chip" style={{ color: PCOLOR[p.priority] }}><Icon name="flag" size={12} /> P{p.priority}</span>}
          </div>
        )}
      </div>
      <div className="hint">Type naturally: dates (tomorrow, fri, 20 dec, 5pm), <b>#course</b> and <b>!1–!4</b> priority. Press <span className="kbd">Q</span> to jump here.</div>
    </>
  );
}

export function TaskItem({ t, showCourse = true }: { t: Task; showCourse?: boolean }) {
  const { state, update } = useStore();
  const { openTask, openId, toast } = useUI();
  const course = showCourse && t.courseId ? state.courses.find((c) => c.id === t.courseId) : undefined;
  const due = t.due ? new Date(t.due) : undefined;
  const days = due ? daysBetween(new Date(), due) : undefined;
  const overdue = !t.done && due && (t.allDay ? days! < 0 : due < new Date());
  const subDone = t.subtasks.filter((s) => s.done).length;

  return (
    <div className={cx('task', t.done && 'done', openId === t.id && 'sel')} onClick={() => openTask(t.id)} role="button" tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') openTask(t.id); }}>
      <button className={cx('check', t.done && 'on')} style={{ ['--c' as string]: PCOLOR[t.priority] }} aria-label={t.done ? 'Mark not done' : 'Complete'}
        onClick={(e) => { e.stopPropagation(); update((s) => toggleTask(s, t.id)); if (!t.done) toast('Task completed', true); }}>
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={t.done ? '#fff' : 'currentColor'} strokeWidth="3.5" strokeLinecap="round"><path d="M5 12l5 5L20 7" /></svg>
      </button>
      <div className="task-body">
        <div className="task-title">{t.title}</div>
        {(due || course || t.subtasks.length > 0 || t.source || t.notes) && (
          <div className="meta">
            {due && <span className={cx(overdue && 'overdue', !overdue && days === 0 && 'soon')}><Icon name="calendar" size={12} />{fmtDue(t.due!, t.allDay)}</span>}
            {t.subtasks.length > 0 && <span><Icon name="check" size={12} />{subDone}/{t.subtasks.length}</span>}
            {t.source && <span title="Imported from a calendar feed"><Icon name="link" size={12} />{state.feeds.find((f) => f.id === t.source!.feedId)?.name ?? 'Imported'}</span>}
            {course && <span><span className="dot" style={{ background: course.color }} />{course.name}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

export function TaskList({ tasks, showCourse, empty }: { tasks: Task[]; showCourse?: boolean; empty?: string }) {
  const sorted = [...tasks].sort(sortTasks);
  if (!sorted.length && empty) return <div className="empty small">{empty}</div>;
  return <div>{sorted.map((t) => <TaskItem key={t.id} t={t} showCourse={showCourse} />)}</div>;
}

export function Section({ title, count, danger, children, action }: { title: string; count?: number; danger?: boolean; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section>
      <h2 className={danger ? 'danger' : ''}>{title}{count !== undefined && <span className="n">{count}</span>}<span className="spacer" />{action}</h2>
      {children}
    </section>
  );
}
