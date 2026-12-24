import { useState } from 'react';
import { useStore } from '../store';
import { useUI } from '../ui';
import { ensureCourse } from '../actions';
import { daysBetween } from '../lib/date';
import { fmtClock } from '../lib/pomodoro';
import { useLobby } from '../lobby';
import { cx } from '../lib/util';
import { Icon } from './Icon';

export function Sidebar({ route, go }: { route: string; go: (r: string) => void }) {
  const { state, update } = useStore();
  const { setPalette, pomo, setSidebar } = useUI();
  const lobby = useLobby();
  const [adding, setAdding] = useState<string | null>(null);
  const open = state.tasks.filter((t) => !t.done);
  const now = new Date();
  const todayCount = open.filter((t) => t.due && daysBetween(now, new Date(t.due)) <= 0).length;
  const nav = (r: string) => { go(r); if (window.innerWidth <= 820) setSidebar(false); };

  const Item = ({ r, icon, label, count }: { r: string; icon: string; label: string; count?: number }) => (
    <button className={cx('nav', (route === r || route.startsWith(`${r}/`)) && 'on')} onClick={() => nav(r)}>
      <span className="ico"><Icon name={icon} /></span>{label}{!!count && <span className="count">{count}</span>}
    </button>
  );

  return (
    <nav className="side" aria-label="Main">
      <div className="side-head">
        <span className="logo"><Icon name="check" size={13} stroke={3} /></span> Planner
        <span className="spacer" />
        <button className="icon-btn" title="Hide sidebar" onClick={() => setSidebar(false)}><Icon name="sidebar" /></button>
      </div>
      <button className="nav" onClick={() => setPalette(true)}><span className="ico"><Icon name="search" /></span>Search<span className="count kbd">Ctrl K</span></button>
      <Item r="today" icon="today" label="Today" count={todayCount} />
      <Item r="upcoming" icon="upcoming" label="Upcoming" />
      <Item r="inbox" icon="inbox" label="All tasks" count={open.length} />
      <Item r="calendar" icon="calendar" label="Calendar" />
      <Item r="timetable" icon="timetable" label="Timetable" />
      <Item r="focus" icon="focus" label="Focus" />
      <Item r="lobby" icon="lobby" label="Study lobby" count={lobby.members.length} />
      <Item r="notes" icon="notes" label="Notes" />

      <div className="side-label">Courses
        <button className="icon-btn" style={{ width: 22, height: 22 }} title="Add course" onClick={() => setAdding('')}><Icon name="plus" size={14} /></button>
      </div>
      {state.courses.filter((c) => !c.archived).map((c) => (
        <button key={c.id} className={cx('nav', route === `course/${c.id}` && 'on')} onClick={() => nav(`course/${c.id}`)}>
          <span className="ico"><span className="dot" style={{ background: c.color }} /></span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
          <span className="count">{open.filter((t) => t.courseId === c.id).length || ''}</span>
        </button>
      ))}
      {adding !== null && (
        <div style={{ padding: '2px 6px' }}>
          <input className="input" autoFocus placeholder="Course name" value={adding} onChange={(e) => setAdding(e.target.value)} onBlur={() => setAdding(null)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setAdding(null);
              if (e.key === 'Enter' && adding.trim()) { const name = adding.trim(); update((s) => ensureCourse(s, name)[0]); setAdding(null); }
            }} />
        </div>
      )}
      {!state.courses.length && adding === null && <div className="small faint" style={{ padding: '2px 10px' }}>Add one, or type #course in a task.</div>}

      <div className="side-foot">
        {(pomo.running || pomo.left < pomo.timer.remaining || pomo.timer.endsAt) && (
          <button className="mini-timer" style={{ width: 'calc(100% - 8px)' }} onClick={() => nav('focus')}>
            <span style={{ color: pomo.timer.phase === 'work' ? 'var(--danger)' : 'var(--ok)' }}><Icon name="focus" /></span>
            {fmtClock(pomo.left)} <span className="muted small">{pomo.timer.phase === 'work' ? 'Focus' : 'Break'}</span>
          </button>
        )}
        <Item r="integrations" icon="plug" label="Integrations" />
        <Item r="settings" icon="settings" label="Settings" />
      </div>
    </nav>
  );
}
