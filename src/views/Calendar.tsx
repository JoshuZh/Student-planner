import { useState } from 'react';
import { useStore } from '../store';
import { useUI } from '../ui';
import { addTask } from '../actions';
import { addDays, fmtTime, sameDay, startOfDay, startOfWeek } from '../lib/date';
import { parseQuickAdd } from '../lib/quickadd';
import { cx } from '../lib/util';
import { Icon } from '../components/Icon';
import { eventsOn } from './Lists';
import type { CalEvent, Task } from '../types';

type Mode = 'month' | 'week';

export function Calendar() {
  const { state, update } = useStore();
  const { openTask, toast } = useUI();
  const [mode, setMode] = useState<Mode>(() => (window.innerWidth < 820 ? 'week' : 'month'));
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [adding, setAdding] = useState<Date | null>(null);
  const [text, setText] = useState('');
  const monday = state.settings.weekStartsMonday;
  const today = new Date();

  const tasksOn = (d: Date) => state.tasks.filter((t) => t.due && sameDay(new Date(t.due), d));
  const colorOf = (x: CalEvent | Task) => state.courses.find((c) => c.id === x.courseId)?.color
    ?? ('feedId' in x ? state.feeds.find((f) => f.id === x.feedId)?.color : undefined) ?? 'var(--accent)';

  const shift = (n: number) => setCursor((c) => mode === 'month' ? new Date(c.getFullYear(), c.getMonth() + n, 1) : addDays(c, 7 * n));
  const title = mode === 'month'
    ? cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    : `${startOfWeek(cursor, monday).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${addDays(startOfWeek(cursor, monday), 6).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;

  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const gridStart = mode === 'month' ? startOfWeek(first, monday) : startOfWeek(cursor, monday);
  const count = mode === 'month' ? 42 : 7;
  const days = Array.from({ length: count }, (_, i) => addDays(gridStart, i));
  const dow = Array.from({ length: 7 }, (_, i) => addDays(gridStart, i).toLocaleDateString(undefined, { weekday: 'short' }));

  const submit = () => {
    const p = parseQuickAdd(text);
    if (!p.title || !adding) return;
    if (!p.due) { p.due = adding; p.allDay = true; }
    update((s) => addTask(s, p));
    toast(`Added “${p.title}”`, true);
    setText(''); setAdding(null);
  };

  const evView = (e: CalEvent) => (
    <div key={e.id} className="ev" style={{ ['--c' as string]: colorOf(e) }} title={`${e.title}${e.location ? ' · ' + e.location : ''}`}
      onClick={(ev) => { ev.stopPropagation(); if (e.url) window.open(e.url, '_blank'); }}>
      {!e.allDay && <span className="faint">{fmtTime(new Date(e.start)).replace(':00', '')} </span>}{e.title}
    </div>
  );
  const taskView = (t: Task) => (
    <div key={t.id} className={cx('ev task-ev', t.done && 'done')} onClick={(ev) => { ev.stopPropagation(); openTask(t.id); }} title={t.title}>
      <span className="dot" style={{ background: t.done ? 'var(--faint)' : colorOf(t), borderRadius: 2 }} />{t.title}
    </div>
  );

  return (
    <div className="page wide">
      <div className="cal-head">
        <h1>{title}</h1>
        <span className="spacer" />
        <div className="seg">
          <button className={mode === 'month' ? 'on' : ''} onClick={() => setMode('month')}>Month</button>
          <button className={mode === 'week' ? 'on' : ''} onClick={() => setMode('week')}>Week</button>
        </div>
        <button className="icon-btn" onClick={() => shift(-1)} aria-label="Previous"><Icon name="left" /></button>
        <button className="btn outline" onClick={() => setCursor(startOfDay(new Date()))}>Today</button>
        <button className="icon-btn" onClick={() => shift(1)} aria-label="Next"><Icon name="right" /></button>
      </div>

      {adding && (
        <div className="quick" style={{ marginBottom: 12 }}>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <span className="chip accent">{adding.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
            <input className="ghost-input" autoFocus placeholder="New task for this day… (add a time like 3pm)" value={text} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') setAdding(null); }} />
            <button className="icon-btn" onClick={() => setAdding(null)}><Icon name="x" /></button>
          </div>
        </div>
      )}

      {mode === 'month' ? (
        <div className="month">
          {dow.map((d) => <div key={d} className="dow">{d}</div>)}
          {days.map((d) => {
            const items = [...eventsOn(state.events, d).map(evView), ...tasksOn(d).map(taskView)];
            return (
              <div key={d.toISOString()} className={cx('cell', d.getMonth() !== cursor.getMonth() && 'out', sameDay(d, today) && 'today')} onClick={() => setAdding(d)}>
                <span className="num">{d.getDate()}</span>
                {items.slice(0, 4)}
                {items.length > 4 && <div className="more" onClick={(e) => { e.stopPropagation(); setCursor(d); setMode('week'); }}>+{items.length - 4} more</div>}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="week">
          {days.map((d) => (
            <div key={d.toISOString()} className={cx('wcol', sameDay(d, today) && 'today')}>
              <div className="wcol-head" onClick={() => setAdding(d)} title="Add task">
                {d.toLocaleDateString(undefined, { weekday: 'short' })}<span className="big">{d.getDate()}</span>
              </div>
              {eventsOn(state.events, d).map((e) => (
                <div key={e.id} className="wcard" style={{ ['--c' as string]: colorOf(e) }} onClick={() => e.url && window.open(e.url, '_blank')}>
                  <div className="t">{e.allDay ? 'All day' : `${fmtTime(new Date(e.start))}${e.end ? ' – ' + fmtTime(new Date(e.end)) : ''}`}</div>
                  {e.title}{e.location && <div className="t">{e.location}</div>}
                </div>
              ))}
              {tasksOn(d).map((t) => (
                <div key={t.id} className="wcard" style={{ ['--c' as string]: colorOf(t), background: 'transparent', border: '1px solid var(--border)', borderLeft: `3px solid ${colorOf(t)}`, ...(t.done ? { color: 'var(--faint)', textDecoration: 'line-through' } : {}) }}
                  onClick={() => openTask(t.id)}>
                  <div className="t">{t.allDay ? 'Due' : `Due ${fmtTime(new Date(t.due!))}`}</div>{t.title}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      <div className="hint" style={{ marginTop: 10 }}>Click a day to add a task. Classes and deadlines from your connected calendars appear automatically.</div>
    </div>
  );
}
