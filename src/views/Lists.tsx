import { useState } from 'react';
import { useStore } from '../store';
import { QuickAdd, Section, TaskList } from '../components/Tasks';
import { sampleData } from '../sample';
import { addDays, daysBetween, fmtTime, relDay, sameDay, startOfDay } from '../lib/date';
import type { CalEvent } from '../types';

function EventRow({ e }: { e: CalEvent }) {
  const { state } = useStore();
  const color = state.courses.find((c) => c.id === e.courseId)?.color ?? state.feeds.find((f) => f.id === e.feedId)?.color ?? 'var(--accent)';
  return (
    <div className="task" style={{ cursor: 'default' }} onClick={() => e.url && window.open(e.url, '_blank')}>
      <span style={{ width: 3, alignSelf: 'stretch', borderRadius: 2, background: color, flex: 'none', marginLeft: 7, marginRight: 8 }} />
      <div className="task-body">
        <div className="task-title">{e.title}</div>
        <div className="meta">
          <span>{e.allDay ? 'All day' : `${fmtTime(new Date(e.start))}${e.end ? ' – ' + fmtTime(new Date(e.end)) : ''}`}</span>
          {e.location && <span>{e.location}</span>}
        </div>
      </div>
    </div>
  );
}

export const eventsOn = (events: CalEvent[], d: Date) =>
  events.filter((e) => sameDay(new Date(e.start), d)).sort((a, b) => a.start.localeCompare(b.start));

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export function Today() {
  const { state } = useStore();
  const now = new Date();
  const open = state.tasks.filter((t) => !t.done && t.due);
  const overdue = open.filter((t) => daysBetween(now, new Date(t.due!)) < 0);
  const today = open.filter((t) => daysBetween(now, new Date(t.due!)) === 0);
  const doneToday = state.tasks.filter((t) => t.done && t.doneAt && sameDay(new Date(t.doneAt), now));
  const events = eventsOn(state.events, now);
  const focus = state.sessions.filter((s) => sameDay(new Date(s.start), now)).reduce((a, s) => a + s.minutes, 0);
  const soon = state.tasks.filter((t) => !t.done && t.due && daysBetween(now, new Date(t.due)) > 0 && daysBetween(now, new Date(t.due)) <= 3);

  return (
    <div className="page">
      <h1>{greeting()}</h1>
      <div className="sub">
        {now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
        {' · '}{today.length + overdue.length} to do{doneToday.length ? ` · ${doneToday.length} done` : ''}{focus ? ` · ${focus} min focused` : ''}
      </div>
      <QuickAdd defaultDue={startOfDay(now)} />
      {!state.tasks.length && !state.feeds.length && <Welcome />}
      {overdue.length > 0 && <Section title="Overdue" count={overdue.length} danger><TaskList tasks={overdue} /></Section>}
      <Section title="Today" count={today.length}>
        <TaskList tasks={today} empty={overdue.length ? 'Nothing else due today.' : 'All clear for today. Enjoy it ✨'} />
      </Section>
      {events.length > 0 && <Section title="Schedule" count={events.length}>{events.map((e) => <EventRow key={e.id} e={e} />)}</Section>}
      {soon.length > 0 && <Section title="Coming up" count={soon.length}><TaskList tasks={soon} /></Section>}
      {doneToday.length > 0 && <Section title="Completed today" count={doneToday.length}><TaskList tasks={doneToday} /></Section>}
    </div>
  );
}

function Welcome() {
  const { update } = useStore();
  return (
    <div className="card" style={{ marginTop: 18 }}>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>Welcome to your planner 👋</div>
      <div className="small muted" style={{ marginBottom: 12 }}>Type a task above, connect your Canvas, Moodle or Outlook calendar to pull in assignments and classes, or explore with sample data.</div>
      <div className="row">
        <a className="btn primary" href="#/integrations">Connect a calendar</a>
        <button className="btn outline" onClick={() => update((s) => sampleData(s))}>Try sample data</button>
      </div>
    </div>
  );
}

export function Upcoming() {
  const { state } = useStore();
  const [weeks, setWeeks] = useState(2);
  const now = startOfDay(new Date());
  const open = state.tasks.filter((t) => !t.done);
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(now, i));
  const later = open.filter((t) => t.due && daysBetween(now, new Date(t.due)) >= weeks * 7);
  const overdue = open.filter((t) => t.due && daysBetween(now, new Date(t.due)) < 0);

  return (
    <div className="page">
      <h1>Upcoming</h1>
      <div className="sub">What's due over the next {weeks} weeks, alongside your classes and events.</div>
      {overdue.length > 0 && <Section title="Overdue" count={overdue.length} danger><TaskList tasks={overdue} /></Section>}
      {days.map((d, i) => {
        const ts = open.filter((t) => t.due && sameDay(new Date(t.due), d));
        const es = eventsOn(state.events, d);
        if (i > 1 && !ts.length && !es.length) return null;
        return (
          <Section key={d.toISOString()} title={relDay(d)} count={ts.length || undefined}
            action={<span className="small faint">{d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>}>
            <TaskList tasks={ts} />
            {es.map((e) => <EventRow key={e.id} e={e} />)}
            {i <= 1 && !ts.length && !es.length && <div className="small faint" style={{ padding: '6px' }}>Nothing scheduled.</div>}
          </Section>
        );
      })}
      {later.length > 0 && <Section title="Later" count={later.length}><TaskList tasks={later} /></Section>}
      <div style={{ marginTop: 16 }}><button className="btn outline" onClick={() => setWeeks(weeks + 2)}>Show 2 more weeks</button></div>
    </div>
  );
}

export function AllTasks({ courseId }: { courseId?: string }) {
  const { state } = useStore();
  const [showDone, setShowDone] = useState(false);
  const scoped = state.tasks.filter((t) => !courseId || t.courseId === courseId);
  const open = scoped.filter((t) => !t.done);
  const dated = open.filter((t) => t.due);
  const undated = open.filter((t) => !t.due);
  const done = scoped.filter((t) => t.done).sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''));
  return (
    <>
      <QuickAdd courseId={courseId} />
      <Section title="Scheduled" count={dated.length}><TaskList tasks={dated} showCourse={!courseId} empty="No dated tasks." /></Section>
      <Section title="No date" count={undated.length}><TaskList tasks={undated} showCourse={!courseId} empty="Nothing here." /></Section>
      {done.length > 0 && (
        <Section title="Completed" count={done.length} action={<button className="btn small" onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide' : 'Show'}</button>}>
          {showDone && <TaskList tasks={done.slice(0, 100)} showCourse={!courseId} />}
        </Section>
      )}
    </>
  );
}

export function Inbox() {
  return (
    <div className="page">
      <h1>All tasks</h1>
      <div className="sub">Everything on your plate, sorted by due date and priority.</div>
      <AllTasks />
    </div>
  );
}

