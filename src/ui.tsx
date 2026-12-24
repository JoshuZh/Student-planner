import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useStore } from './store';
import { initialTimer, lengthOf, minutesFor, nextPhase, remainingMs, type Timer } from './lib/pomodoro';
import { uid } from './lib/util';

interface Toast { msg: string; undo?: boolean }
interface Pomo {
  timer: Timer; running: boolean; left: number;
  start: () => void; pause: () => void; reset: () => void; skip: () => void; /** Start focusing for this long, to finish together with a friend. */ focusFor: (ms: number) => void; setTask: (id?: string) => void;
}
interface UI {
  openTask: (id: string | null) => void; openId: string | null;
  toast: (msg: string, undo?: boolean) => void;
  palette: boolean; setPalette: (v: boolean) => void;
  sidebar: boolean; setSidebar: (v: boolean) => void;
  pomo: Pomo;
}
const Ctx = createContext<UI | null>(null);
const TKEY = 'student-planner:timer';

function beep() {
  try {
    const a = new AudioContext();
    [0, 0.25, 0.5].forEach((t) => {
      const o = a.createOscillator(); const g = a.createGain();
      o.frequency.value = 880; g.gain.setValueAtTime(0.0001, a.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.2, a.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + t + 0.2);
      o.connect(g).connect(a.destination); o.start(a.currentTime + t); o.stop(a.currentTime + t + 0.22);
    });
  } catch { /* audio unavailable */ }
}

export function UIProvider({ children }: { children: ReactNode }) {
  const { state, update } = useStore();
  const cfg = state.settings.pomo;
  const [openId, openTask] = useState<string | null>(null);
  const [toastState, setToast] = useState<Toast | null>(null);
  const [palette, setPalette] = useState(false);
  const [sidebar, setSidebar] = useState(() => window.innerWidth > 820);
  const [timer, setTimer] = useState<Timer>(() => {
    try { return JSON.parse(localStorage.getItem(TKEY) || '') as Timer; } catch { return initialTimer(cfg); }
  });
  const [now, setNow] = useState(Date.now());
  const toastT = useRef<number>(undefined);

  const toast = useCallback((msg: string, undo = false) => {
    setToast({ msg, undo });
    clearTimeout(toastT.current);
    toastT.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => { localStorage.setItem(TKEY, JSON.stringify(timer)); }, [timer]);

  const running = !!timer.endsAt;
  const left = remainingMs(timer, now);

  useEffect(() => {
    if (!running) return;
    const i = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(i);
  }, [running]);

  // Phase complete.
  useEffect(() => {
    if (!running || left > 0) return;
    if (timer.phase === 'work') {
      const ms = lengthOf(timer, cfg);
      const minutes = Math.round(ms / 60_000);
      if (minutes) update((s) => ({ ...s, sessions: [...s.sessions, { id: uid(), start: new Date(timer.endsAt! - ms).toISOString(), minutes, taskId: timer.taskId }] }));
    }
    const nxt = nextPhase(timer, cfg);
    setTimer(nxt);
    beep();
    const msg = nxt.phase === 'work' ? 'Break over. Ready to focus?' : `Nice work! Take a ${minutesFor(nxt.phase, cfg)} minute break.`;
    if ('Notification' in window && Notification.permission === 'granted') new Notification('Focus timer', { body: msg });
    toast(msg);
    document.title = 'Planner';
  }, [running, left, timer, cfg, update, toast]);

  useEffect(() => {
    if (running) document.title = `${Math.ceil(left / 60000)}m · ${timer.phase === 'work' ? 'Focus' : 'Break'}`;
  }, [running, left, timer.phase]);

  const pomo: Pomo = {
    timer, running, left,
    start: () => {
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
      setTimer((t) => ({ ...t, endsAt: Date.now() + t.remaining })); setNow(Date.now());
    },
    pause: () => setTimer((t) => ({ ...t, remaining: remainingMs(t), endsAt: undefined })),
    reset: () => setTimer((t) => ({ ...initialTimer(cfg), taskId: t.taskId })),
    skip: () => setTimer((t) => nextPhase({ ...t, endsAt: undefined }, cfg)),
    focusFor: (ms) => { setTimer((t) => ({ phase: 'work', remaining: ms, span: ms, endsAt: Date.now() + ms, round: t.phase === 'work' ? t.round : 1, taskId: t.taskId })); setNow(Date.now()); },
    setTask: (taskId) => setTimer((t) => ({ ...t, taskId })),
  };

  return (
    <Ctx.Provider value={{ openTask, openId, toast, palette, setPalette, sidebar, setSidebar, pomo }}>
      {children}
      {toastState && <ToastView t={toastState} close={() => setToast(null)} />}
    </Ctx.Provider>
  );
}

function ToastView({ t, close }: { t: Toast; close: () => void }) {
  const { undo } = useStore();
  return (
    <div className="toast" role="status">
      <span>{t.msg}</span>
      {t.undo && <button onClick={() => { undo(); close(); }}>Undo</button>}
    </div>
  );
}

export function useUI() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useUI outside provider');
  return c;
}
