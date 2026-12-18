import { useStore } from '../store';
import { useUI } from '../ui';
import { Icon } from '../components/Icon';
import { fmtClock, minutesFor } from '../lib/pomodoro';
import { addDays, sameDay, startOfDay } from '../lib/date';

export function Focus() {
  const { state } = useStore();
  const { pomo, openTask } = useUI();
  const { timer, running, left } = pomo;
  const total = minutesFor(timer.phase, state.settings.pomo) * 60_000;
  const frac = Math.min(1, Math.max(0, 1 - left / total));
  const R = 130, C = 2 * Math.PI * R;
  const color = timer.phase === 'work' ? 'var(--danger)' : 'var(--ok)';
  const open = state.tasks.filter((t) => !t.done).sort((a, b) => (a.due ?? '~').localeCompare(b.due ?? '~'));
  const task = state.tasks.find((t) => t.id === timer.taskId);

  const now = new Date();
  const mins = (d: Date) => state.sessions.filter((s) => sameDay(new Date(s.start), d)).reduce((a, s) => a + s.minutes, 0);
  const week = Array.from({ length: 7 }, (_, i) => addDays(startOfDay(now), i - 6));
  const weekTotal = week.reduce((a, d) => a + mins(d), 0);
  const max = Math.max(60, ...week.map(mins));
  let streak = 0;
  for (let d = mins(now) ? startOfDay(now) : addDays(startOfDay(now), -1); mins(d) > 0 && streak < 366; d = addDays(d, -1)) streak++;

  return (
    <div className="page">
      <h1>Focus</h1>
      <div className="sub">Pomodoro: {state.settings.pomo.work} min focus, {state.settings.pomo.short} min break, a {state.settings.pomo.long} min break every {state.settings.pomo.every} rounds.</div>
      <div className="focus">
        <div className="ring">
          <svg width="280" height="280">
            <circle cx="140" cy="140" r={R} fill="none" stroke="var(--border)" strokeWidth="6" />
            <circle cx="140" cy="140" r={R} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} style={{ transition: 'stroke-dashoffset .3s linear' }} />
          </svg>
          <div className="time">{fmtClock(left)}</div>
          <div className="phase">{timer.phase === 'work' ? `Focus · round ${timer.round}` : timer.phase === 'short' ? 'Short break' : 'Long break'}</div>
        </div>
        <div className="row" style={{ marginTop: 18 }}>
          <button className="icon-btn" title="Reset" onClick={pomo.reset}><Icon name="reset" /></button>
          <button className="btn primary" style={{ padding: '8px 26px', fontSize: 15 }} onClick={running ? pomo.pause : pomo.start}>
            <Icon name={running ? 'pause' : 'play'} size={14} /> {running ? 'Pause' : left < total ? 'Resume' : 'Start'}
          </button>
          <button className="icon-btn" title="Skip to next phase" onClick={pomo.skip}><Icon name="skip" /></button>
        </div>
        <div className="row" style={{ marginTop: 18, width: '100%', maxWidth: 420 }}>
          <select className="input" value={timer.taskId ?? ''} onChange={(e) => pomo.setTask(e.target.value || undefined)} aria-label="Task to focus on">
            <option value="">What are you working on? (optional)</option>
            {open.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
          {task && <button className="btn" onClick={() => openTask(task.id)}>Open</button>}
        </div>
        <div className="stats">
          <div className="stat"><div className="v">{mins(now)}<span className="small muted"> min</span></div><div className="l">Today</div></div>
          <div className="stat"><div className="v">{weekTotal}<span className="small muted"> min</span></div><div className="l">Last 7 days</div></div>
          <div className="stat"><div className="v">{streak}<span className="small muted"> day{streak === 1 ? '' : 's'}</span></div><div className="l">Streak</div></div>
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 90, width: '100%', marginTop: 18 }}>
          {week.map((d) => (
            <div key={d.toISOString()} style={{ flex: 1, textAlign: 'center' }} title={`${mins(d)} min`}>
              <div style={{ height: 60, display: 'flex', alignItems: 'flex-end' }}>
                <div style={{ width: '100%', height: `${(mins(d) / max) * 100}%`, minHeight: 2, background: sameDay(d, now) ? 'var(--accent)' : 'var(--bg-active)', borderRadius: 3 }} />
              </div>
              <div className="small faint">{d.toLocaleDateString(undefined, { weekday: 'narrow' })}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
