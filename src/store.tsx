import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { State } from './types';

const KEY = 'student-planner:v1';

export const initialState = (): State => ({
  version: 1,
  courses: [],
  tasks: [],
  events: [],
  classes: [],
  offers: {},
  feeds: [],
  sessions: [],
  notes: [],
  grades: [],
  settings: { theme: 'system', pomo: { work: 25, short: 5, long: 15, every: 4 }, weekStartsMonday: true },
});

export function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return initialState();
    const parsed = JSON.parse(raw) as Partial<State>;
    const base = initialState();
    return { ...base, ...parsed, settings: { ...base.settings, ...parsed.settings, pomo: { ...base.settings.pomo, ...parsed.settings?.pomo } } };
  } catch {
    return initialState();
  }
}

type Update = (fn: (s: State) => State) => void;
interface Ctx { state: State; /** Latest state, for code that outlives a render. */ getState: () => State; update: Update; undo: () => void; canUndo: boolean }
const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(load);
  const latest = useRef(state);
  latest.current = state;
  const getState = useCallback(() => latest.current, []);
  const history = useRef<State[]>([]);
  const [canUndo, setCanUndo] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(state)), 150);
    return () => clearTimeout(t);
  }, [state]);

  // Keep tabs in sync.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === KEY) setState(load()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const update: Update = useCallback((fn) => {
    setState((s) => {
      history.current = [...history.current.slice(-30), s];
      return fn(s);
    });
    setCanUndo(true);
  }, []);

  const undo = useCallback(() => {
    const prev = history.current.pop();
    if (prev) setState(prev);
    setCanUndo(history.current.length > 0);
  }, []);

  return <StoreCtx.Provider value={{ state, getState, update, undo, canUndo }}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('useStore outside provider');
  return c;
}
