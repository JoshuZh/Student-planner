import { useEffect, useRef } from 'react';
import { useStore } from './store';
import { useUI } from './ui';
import { useRoute } from './router';
import { Sidebar } from './components/Sidebar';
import { Palette } from './components/Palette';
import { TaskPanel } from './components/TaskPanel';
import { Icon } from './components/Icon';
import { useAutoSync } from './components/Connections';
import { Inbox, Today, Upcoming } from './views/Lists';
import { Calendar } from './views/Calendar';
import { Timetable, fillFromUnsw } from './views/Timetable';
import { Focus } from './views/Focus';
import { Lobby } from './views/Lobby';
import { LobbyInvite } from './components/LobbyInvite';
import { NoteEditor, Notes } from './views/Notes';
import { CourseView } from './views/Course';
import { Integrations, syncFeed } from './views/Integrations';
import { Settings } from './views/Settings';
import { courseCode } from './lib/classes';
import { coursesToFill } from './lib/unsw';
import { cx } from './lib/util';

const isTyping = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
};

export function App() {
  const { state, update, undo } = useStore();
  const ui = useUI();
  const [route, go] = useRoute();
  const gPressed = useRef(0);

  // Theme
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = state.settings.theme === 'dark' || (state.settings.theme === 'system' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#191919' : '#ffffff');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [state.settings.theme]);

  // Shortcuts
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); ui.setPalette(!ui.palette); return; }
      if (isTyping(e) || ui.palette) return;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
      if (mod || e.altKey) return;
      const key = e.key.toLowerCase();
      if (Date.now() - gPressed.current < 800) {
        const map: Record<string, string> = { t: 'today', u: 'upcoming', a: 'inbox', c: 'calendar', w: 'timetable', f: 'focus', l: 'lobby', n: 'notes', s: 'settings', i: 'integrations' };
        gPressed.current = 0;
        if (map[key]) { e.preventDefault(); go(map[key]); }
        return;
      }
      if (key === 'g') { gPressed.current = Date.now(); return; }
      if (key === 'q') {
        e.preventDefault();
        const el = document.getElementById('quick-add');
        if (el) el.focus(); else { go('inbox'); setTimeout(() => document.getElementById('quick-add')?.focus(), 50); }
      }
      if (key === '[') ui.setSidebar(!ui.sidebar);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [ui, go, undo]);

  // Auto-sync feeds older than an hour, now and every 15 minutes.
  const feedsRef = useRef(state.feeds);
  feedsRef.current = state.feeds;
  useEffect(() => {
    const tick = () => feedsRef.current
      .filter((f) => !f.url.startsWith('file:') && (!f.lastSync || Date.now() - Date.parse(f.lastSync) > 3_600_000))
      .forEach((f) => syncFeed(f, update).catch(() => {}));
    tick();
    const i = setInterval(tick, 15 * 60_000);
    return () => clearInterval(i);
  }, [update]);

  useAutoSync();

  // Put new courses from connected accounts on the timetable, once each, if that's switched on.
  const tried = useRef(new Set<string>());
  const unsw = state.settings.unsw;
  useEffect(() => {
    if (!unsw) return;
    const todo = coursesToFill(state, unsw.term, unsw.year).map((c) => ({ id: c.id, code: courseCode(c.name)! })).filter((c) => !tried.current.has(`${c.code} ${unsw.term} ${unsw.year}`));
    if (!todo.length) return;
    todo.forEach((c) => tried.current.add(`${c.code} ${unsw.term} ${unsw.year}`));
    fillFromUnsw(todo, unsw.term, unsw.year, update).then((r) => { if (r.filled) ui.toast(`Added ${r.filled} ${r.filled === 1 ? 'course' : 'courses'} to your timetable`, true); });
  }, [state.courses, state.offers, unsw, update]);

  const [base, arg] = route.split('/');
  let view;
  switch (base) {
    case 'upcoming': view = <Upcoming />; break;
    case 'inbox': view = <Inbox />; break;
    case 'calendar': view = <Calendar />; break;
    case 'timetable': view = <Timetable />; break;
    case 'focus': view = <Focus />; break;
    case 'lobby': view = <Lobby invited={arg} go={go} />; break;
    case 'notes': view = arg ? <NoteEditor key={arg} id={arg} go={go} /> : <Notes go={go} />; break;
    case 'course': view = <CourseView key={arg} id={arg} go={go} />; break;
    case 'integrations': view = <Integrations />; break;
    case 'settings': view = <Settings />; break;
    default: view = <Today />;
  }

  return (
    <div className={cx('app', !ui.sidebar && 'collapsed')}>
      <Sidebar route={route} go={go} />
      {ui.sidebar && <div className="scrim" onClick={() => ui.setSidebar(false)} />}
      <main className="main">
        <div className="topbar">
          {!ui.sidebar && <button className="icon-btn" title="Show sidebar ([)" onClick={() => ui.setSidebar(true)}><Icon name="menu" /></button>}
          <span className="spacer" />
          <button className="icon-btn" title="Search (Ctrl K)" onClick={() => ui.setPalette(true)}><Icon name="search" /></button>
        </div>
        {view}
      </main>
      {ui.openId && <TaskPanel />}
      <LobbyInvite />
      {ui.palette && <Palette go={go} />}
    </div>
  );
}
