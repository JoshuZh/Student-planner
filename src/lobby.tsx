import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useUI } from './ui';
import { CHARACTERS, CHEERS, JUMPERS, fromWire, type Cheer, type CheerKind, type Member, type Profile } from './lib/lobby';

const PROFILE_KEY = 'student-planner:lobby';
/** Per tab, so a reload puts you back in your seat but a new visit doesn't. */
const ROOM_KEY = 'student-planner:lobby-room';
const BUBBLE_MS = 5000;

const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
function loadProfile(): Profile {
  const fresh = { name: '', character: pick(CHARACTERS), color: pick(JUMPERS) };
  try { return { ...fresh, ...JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}') }; } catch { return fresh; }
}

type Connection = 'out' | 'joining' | 'in' | 'reconnecting';
interface Lobby {
  /** Room code, "open" for the open lobby, or null when not in a room. */
  room: string | null;
  connection: Connection;
  error: string | null;
  members: Member[];
  me: string | null;
  profile: Profile; setProfile: (p: Profile) => void;
  /** What you're working on, shown to friends in a private room. */
  note: string; setNote: (n: string) => void;
  /** Latest thing each person said, by member id. */
  bubbles: Record<string, Cheer>;
  /** Someone asking you to study with them. */
  invite: Member | null; dismissInvite: () => void;
  join: (room: string) => void; leave: () => void;
  cheer: (kind: CheerKind, to?: string) => void;
  /** Start your timer so it ends when theirs does. */
  studyWith: (m: Member) => void;
}
const Ctx = createContext<Lobby | null>(null);

export function LobbyProvider({ children }: { children: ReactNode }) {
  const { pomo, toast } = useUI();
  const [room, setRoom] = useState<string | null>(() => sessionStorage.getItem(ROOM_KEY));
  const [connection, setConnection] = useState<Connection>('out');
  const [error, setError] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [seat, setSeat] = useState<{ id: string; key: string } | null>(null);
  const [profile, setProfile] = useState(loadProfile);
  const [note, setNote] = useState('');
  const [bubbles, setBubbles] = useState<Record<string, Cheer>>({});
  const [inviter, setInviter] = useState<string | null>(null);
  const live = useRef({ members, seat, profile });
  live.current = { members, seat, profile };

  useEffect(() => { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); }, [profile]);

  const leave = useCallback(() => { setRoom(null); setError(null); }, []);
  const join = useCallback((r: string) => { setError(null); setRoom(r); }, []);

  // Stay connected to the room, on whichever page you're on, until you leave it.
  useEffect(() => {
    if (!room) { sessionStorage.removeItem(ROOM_KEY); return; }
    sessionStorage.setItem(ROOM_KEY, room);
    setConnection('joining');
    let es: EventSource;
    let retry = 0;
    const timers = new Map<string, number>();
    const open = () => {
      const p = live.current.profile;
      es = new EventSource(`/api/lobby/stream?${new URLSearchParams({ room, name: p.name, character: p.character, color: p.color })}`);
      es.addEventListener('hello', (e) => { setSeat(JSON.parse(e.data)); setConnection('in'); });
      es.addEventListener('room', (e) => setMembers(JSON.parse(e.data).members.map((m: Parameters<typeof fromWire>[0]) => fromWire(m))));
      es.addEventListener('full', () => { es.close(); setRoom(null); setError(room === 'open' ? 'The open lobby is full right now. Try again in a few minutes.' : 'That room is full. Rooms seat 8 people.'); });
      es.addEventListener('cheer', (e) => {
        const c = JSON.parse(e.data) as Cheer;
        setBubbles((b) => ({ ...b, [c.from]: c }));
        clearTimeout(timers.get(c.from));
        timers.set(c.from, window.setTimeout(() => setBubbles(({ [c.from]: _, ...rest }) => rest), BUBBLE_MS));
        const { members, seat } = live.current;
        if (c.from === seat?.id || (c.to && c.to !== seat?.id)) return;
        const who = members.find((m) => m.id === c.from);
        if (!who) return;
        if (c.kind === 'invite') setInviter(c.from);
        else if (c.to || !location.hash.startsWith('#/lobby')) toast(`${who.name}: ${CHEERS[c.kind].bubble}`);
      });
      es.onerror = () => {
        setConnection('reconnecting');
        // The browser retries dropped streams itself, but gives up when the server answers with an error.
        if (es.readyState === EventSource.CLOSED) { clearTimeout(retry); retry = window.setTimeout(open, 4000); }
      };
    };
    open();
    return () => {
      es.close();
      clearTimeout(retry);
      timers.forEach((t) => clearTimeout(t));
      setConnection('out'); setMembers([]); setSeat(null); setBubbles({}); setInviter(null);
    };
  }, [room, toast]);

  const send = useCallback(async (body: object) => {
    const key = live.current.seat?.key;
    if (!key) return 0;
    try { return (await fetch('/api/lobby/act', { method: 'POST', body: JSON.stringify({ key, ...body }) })).status; } catch { return 0; }
  }, []);

  // Tell the room when your timer, name, character or note changes.
  const { phase, endsAt } = pomo.timer;
  useEffect(() => {
    if (!seat) return;
    let t = 0;
    const tell = async () => {
      const status = await send({ type: 'status', state: !endsAt ? 'idle' : phase === 'work' ? 'study' : 'break', left: endsAt ? endsAt - Date.now() : 0, note, ...profile });
      if (status === 429) t = window.setTimeout(tell, 1500);
    };
    t = window.setTimeout(tell, 250);
    // Repeat now and then: free hosts put a server to sleep when no requests come in, even with streams open.
    const again = setInterval(tell, 5 * 60_000);
    return () => { clearTimeout(t); clearInterval(again); };
  }, [seat, phase, endsAt, note, profile, send]);

  const cheer = useCallback((kind: CheerKind, to?: string) => {
    send({ type: 'cheer', kind, to }).then((s) => {
      if (s === 429) toast('Slow down a little, then try again.');
      else if (s === 404) toast('They just left the room.');
      else if (s !== 200) toast('That didn’t send. Check your connection.');
    });
  }, [send, toast]);

  const studyWith = (m: Member) => {
    setInviter(null);
    // Read them again: their timer may have changed since the button appeared.
    const left = (live.current.members.find((x) => x.id === m.id) ?? m).endsAt - Date.now();
    if (m.state === 'study' && left > 0) pomo.focusFor(left);
    else if (!pomo.running) pomo.start();
  };

  const invite = members.find((m) => m.id === inviter) ?? null;
  return (
    <Ctx.Provider value={{ room, connection, error, members, me: seat?.id ?? null, profile, setProfile, note, setNote, bubbles, invite, dismissInvite: () => setInviter(null), join, leave, cheer, studyWith }}>
      {children}
    </Ctx.Provider>
  );
}

export function useLobby() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useLobby outside provider');
  return c;
}
