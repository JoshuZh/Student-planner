import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store';
import { useUI } from '../ui';
import { fmtDue } from '../lib/date';
import { Icon } from './Icon';

interface Item { group: string; label: string; icon: string; hint?: string; run: () => void }

export function Palette({ go }: { go: (r: string) => void }) {
  const { state, update } = useStore();
  const { setPalette, openTask, pomo } = useUI();
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const close = () => setPalette(false);

  const items = useMemo<Item[]>(() => {
    const nav = (label: string, r: string, icon: string): Item => ({ group: 'Go to', label, icon, run: () => go(r) });
    const base: Item[] = [
      { group: 'Actions', label: 'New task', icon: 'plus', hint: 'Q', run: () => { go('inbox'); setTimeout(() => document.getElementById('quick-add')?.focus(), 50); } },
      { group: 'Actions', label: pomo.running ? 'Pause focus timer' : 'Start focus timer', icon: 'focus', run: () => (pomo.running ? pomo.pause() : pomo.start()) },
      { group: 'Actions', label: 'Toggle dark mode', icon: 'sun', run: () => update((s) => ({ ...s, settings: { ...s.settings, theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' } })) },
      nav('Today', 'today', 'today'), nav('Upcoming', 'upcoming', 'upcoming'), nav('All tasks', 'inbox', 'inbox'), nav('Calendar', 'calendar', 'calendar'), nav('Timetable', 'timetable', 'timetable'),
      nav('Focus', 'focus', 'focus'), nav('Study lobby', 'lobby', 'lobby'), nav('Notes', 'notes', 'notes'), nav('Integrations', 'integrations', 'plug'), nav('Settings', 'settings', 'settings'),
      ...state.courses.map((c) => nav(c.name, `course/${c.id}`, 'book')),
    ];
    const ql = q.toLowerCase().trim();
    if (!ql) return base;
    const tasks: Item[] = state.tasks.filter((t) => t.title.toLowerCase().includes(ql)).slice(0, 8)
      .map((t) => ({ group: 'Tasks', label: t.title, icon: t.done ? 'check' : 'inbox', hint: t.due ? fmtDue(t.due, t.allDay) : undefined, run: () => openTask(t.id) }));
    const notes: Item[] = state.notes.filter((n) => (n.title + n.body).toLowerCase().includes(ql)).slice(0, 5)
      .map((n) => ({ group: 'Notes', label: n.title || 'Untitled', icon: 'notes', run: () => go(`notes/${n.id}`) }));
    return [...base.filter((x) => x.label.toLowerCase().includes(ql)), ...tasks, ...notes];
  }, [q, state, go, openTask, pomo, update]);

  useEffect(() => setI(0), [q]);

  const run = (it?: Item) => { if (it) { close(); it.run(); } };
  let lastGroup = '';
  return (
    <div className="overlay" onMouseDown={close}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Command palette">
        <input className="ghost-input" autoFocus placeholder="Search tasks, notes, pages or actions…" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') close();
            if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(items.length - 1, x + 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
            if (e.key === 'Enter') run(items[i]);
          }} />
        <ul>
          {items.map((it, idx) => {
            const head = it.group !== lastGroup ? (lastGroup = it.group) : null;
            return (
              <div key={it.group + it.label + idx}>
                {head && <li className="grp">{head}</li>}
                <li className={idx === i ? 'on' : ''} onMouseEnter={() => setI(idx)} onClick={() => run(it)}>
                  <span className="muted"><Icon name={it.icon} /></span>{it.label}<span className="spacer" />{it.hint && <span className="small faint">{it.hint}</span>}
                </li>
              </div>
            );
          })}
          {!items.length && <li className="grp">No results</li>}
        </ul>
      </div>
    </div>
  );
}
