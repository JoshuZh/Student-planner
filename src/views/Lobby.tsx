import { useEffect, useState } from 'react';
import { useLobby } from '../lobby';
import { useStore } from '../store';
import { useUI } from '../ui';
import { Icon } from '../components/Icon';
import { EmptySeat, Student } from '../components/Student';
import { CHARACTERS, CHEERS, JUMPERS, describe, isLocalHost, newCode, parseCode, pose, seatsFor, type CheerKind, type Member } from '../lib/lobby';
import { fmtClock } from '../lib/pomodoro';
import { cx } from '../lib/util';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function Lobby({ invited, go }: { invited?: string; go: (r: string) => void }) {
  const { room } = useLobby();
  return room ? <Room go={go} /> : <Entrance invited={invited ? parseCode(invited) : null} go={go} />;
}

function Entrance({ invited, go }: { invited: string | null; go: (r: string) => void }) {
  const { profile, setProfile, join, error } = useLobby();
  const [code, setCode] = useState(invited ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const [here, setHere] = useState<number | null>(null);
  useEffect(() => { fetch('/api/lobby/open').then((r) => r.json()).then((d) => setHere(d.here)).catch(() => {}); }, []);

  const enter = (room: string) => {
    if (!profile.name.trim()) {
      setProblem('Add your name first, so people know who’s sitting there.');
      document.getElementById('lobby-name')?.focus();
      return;
    }
    join(room);
    go(room === 'open' ? 'lobby' : `lobby/${room}`);
  };
  const enterCode = () => {
    const c = parseCode(code);
    if (c) enter(c); else setProblem('Room codes are 6 letters and numbers. You can also paste the whole invite link.');
  };

  return (
    <div className="page">
      <h1>Study lobby</h1>
      <div className="sub">Take a seat and study alongside your friends, or whoever else is around.</div>
      {(problem ?? error) && <div className="notice" role="alert">{problem ?? error}</div>}
      <div className="entrance">
        <div className="me">
          <div className="room solo"><Student character={profile.character} color={profile.color} pose="study" /></div>
          <label className="field">Your name
            <input id="lobby-name" className="input" maxLength={20} autoComplete="nickname" value={profile.name} onChange={(e) => { setProfile({ ...profile, name: e.target.value }); setProblem(null); }} />
          </label>
          <label className="field">Character
            <select className="input" value={profile.character} onChange={(e) => setProfile({ ...profile, character: e.target.value as typeof profile.character })}>
              {CHARACTERS.map((c) => <option key={c} value={c}>{cap(c)}</option>)}
            </select>
          </label>
          <div className="swatches" role="group" aria-label="Jumper colour">
            {JUMPERS.map((c, i) => <button key={c} style={{ background: c }} aria-label={`Colour ${i + 1}`} aria-pressed={profile.color === c} onClick={() => setProfile({ ...profile, color: c })} />)}
          </div>
        </div>
        <div>
          <h2 style={{ marginTop: 0 }}>With friends</h2>
          {invited ? <>
            <p>You’re invited to room <b>{invited}</b>.</p>
            <button className="btn primary" onClick={() => enter(invited)}>Join room</button>
          </> : <>
            <p className="muted">Start a private room and send your friends the link. Up to 8 people.</p>
            <button className="btn primary" onClick={() => enter(newCode())}>Start a room</button>
            <form className="row" style={{ marginTop: 16, flexWrap: 'nowrap' }} onSubmit={(e) => { e.preventDefault(); enterCode(); }}>
              <input className="input" placeholder="Room code or link" aria-label="Room code or link" value={code} onChange={(e) => { setCode(e.target.value); setProblem(null); }} />
              <button className="btn outline" style={{ flex: 'none' }}>Join room</button>
            </form>
          </>}
          <h2>Open lobby</h2>
          <p className="muted">Sit with students you don’t know. They see your name, character and timer, never your tasks, and there’s no chat, only cheers.{here !== null && (here ? ` ${here} ${here === 1 ? 'person is' : 'people are'} here now.` : ' Nobody is here right now.')}</p>
          <button className="btn outline" onClick={() => enter('open')}>Join the open lobby</button>
        </div>
      </div>
    </div>
  );
}

function Room({ go }: { go: (r: string) => void }) {
  const { state } = useStore();
  const { pomo, toast } = useUI();
  const { room, connection, members, me, bubbles, note, setNote, leave, cheer, studyWith } = useLobby();
  const [target, setTarget] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(i); }, []);

  const open = room === 'open';
  const link = `${location.origin}${location.pathname}#/lobby/${room}`;
  const to = members.find((m) => m.id === target && m.id !== me);
  const studying = members.filter((m) => m.state === 'study').length;
  const seats = seatsFor(members.length, open ? 12 : 8);
  // Your own seat first, so you can always find yourself.
  const sitting = [...members].sort((a, b) => Number(b.id === me) - Number(a.id === me));

  const share = async () => {
    setSharing(true);
    try { await navigator.clipboard.writeText(link); toast('Invite link copied'); } catch { /* the link is on screen to copy by hand */ }
  };
  const send = (kind: CheerKind) => {
    // Asking someone to study with you starts your own timer, so there's a session for them to join.
    if (kind === 'invite' && !(pomo.running && pomo.timer.phase === 'work')) {
      if (pomo.timer.phase === 'work') pomo.start(); else pomo.focusFor(state.settings.pomo.work * 60_000);
      setTimeout(() => cheer(kind, to?.id), 600);
    } else cheer(kind, to?.id);
  };

  return (
    <div className="page wide">
      <div className="cal-head">
        <h1>{open ? 'Open lobby' : `Room ${room}`}</h1>
        <span className="muted" aria-live="polite">{connection === 'in' ? `${members.length} here, ${studying} studying` : connection === 'joining' ? 'Finding you a seat…' : 'Connection lost. Reconnecting…'}</span>
        <span className="spacer" />
        {!open && <button className="btn outline" onClick={share}><Icon name="link" size={14} /> Invite friends</button>}
        <button className="btn" onClick={() => { leave(); go('lobby'); }}>Leave</button>
      </div>
      {sharing && !open && (
        <div className="notice">
          <input className="input" style={{ flex: '1 1 260px', width: 'auto' }} readOnly value={link} aria-label="Invite link" onFocus={(e) => e.target.select()} />
          <button className="icon-btn" title="Close" onClick={() => setSharing(false)}><Icon name="x" /></button>
          {isLocalHost(location.hostname) && <span style={{ flexBasis: '100%' }}>This link only opens on this computer, because the planner is running here. Friends can join once it’s hosted online.</span>}
        </div>
      )}

      <div className={cx('room', connection !== 'in' && 'offline')}>
        <Wall now={now} />
        <ul className="seats">
          {Array.from({ length: seats }, (_, i) => sitting[i]
            ? <Seat key={sitting[i].id} m={sitting[i]} now={now} mine={sitting[i].id === me} picked={sitting[i].id === to?.id} bubble={bubbles[sitting[i].id] && CHEERS[bubbles[sitting[i].id].kind].bubble} onPick={() => setTarget(sitting[i].id === target ? null : sitting[i].id)} />
            : <li key={`empty-${i}`} className="seat"><EmptySeat /></li>)}
        </ul>
      </div>

      <div className="lobby-bar">
        <div className="row">
          <span className="clock">{fmtClock(pomo.left)}</span>
          <button className="btn primary" onClick={pomo.running ? pomo.pause : pomo.start}><Icon name={pomo.running ? 'pause' : 'play'} size={13} /> {pomo.running ? 'Pause' : pomo.timer.phase === 'work' ? 'Start studying' : 'Start break'}</button>
          <button className="icon-btn" title="Skip to next phase" onClick={pomo.skip}><Icon name="skip" /></button>
        </div>
        <div className="row cheers">
          <span className="muted small">{to ? <>To {to.name} <button className="linkish" onClick={() => setTarget(null)}>Send to everyone</button></> : 'To everyone'}</span>
          {to?.state === 'study' && <button className="btn primary" onClick={() => studyWith(to)}>Join their timer</button>}
          {(Object.keys(CHEERS) as CheerKind[]).map((k) => <button key={k} className="btn outline" disabled={connection !== 'in' || members.length < 2} onClick={() => send(k)}>{CHEERS[k].label}</button>)}
        </div>
      </div>
      {!open && (
        <label className="field" style={{ maxWidth: 420, marginTop: 16 }}>What are you working on? Everyone in this room can see it.
          <input className="input" list="lobby-tasks" maxLength={60} value={note} onChange={(e) => setNote(e.target.value)} />
          <datalist id="lobby-tasks">{state.tasks.filter((t) => !t.done).slice(0, 30).map((t) => <option key={t.id} value={t.title} />)}</datalist>
        </label>
      )}
      {members.length === 1 && <p className="muted">{open ? 'You’re the first one here. Anyone who joins the open lobby will sit with you.' : 'You’re the only one here. Invite friends to fill the other seats.'}</p>}
      {members.length > 1 && !to && <p className="muted small">Select someone to cheer just them on or join their timer.</p>}
    </div>
  );
}

function Seat({ m, now, mine, picked, bubble, onPick }: { m: Member; now: number; mine: boolean; picked: boolean; bubble?: string; onPick: () => void }) {
  const body = <>
    <Student character={m.character} color={m.color} pose={pose(m, now)} delay={(parseInt(m.id.slice(0, 4), 16) % 70) / 10} />
    <span className="plate"><b>{m.name}{mine && ' (you)'}</b><span>{describe(m, now)}</span>{m.note && <span>{m.note}</span>}</span>
  </>;
  return (
    <li className={cx('seat', picked && 'picked')}>
      {mine ? <div>{body}</div> : <button aria-pressed={picked} onClick={onPick}>{body}</button>}
      {bubble && <span className="bubble" role="status">{bubble}</span>}
    </li>
  );
}

/** Bookshelves and a window whose sky follows the real time of day. */
function Wall({ now }: { now: number }) {
  const h = new Date(now).getHours();
  const sky = h >= 7 && h < 17 ? '#a9d3ec' : (h >= 5 && h < 7) || (h >= 17 && h < 20) ? '#e9a987' : '#1d2b4a';
  const night = h < 5 || h >= 20;
  return (
    <svg className="wall" viewBox="0 0 880 130" preserveAspectRatio="xMidYMax slice" aria-hidden>
      {[30, 600].map((x) => (
        <g key={x}>
          <rect x={x} y="14" width="250" height="116" fill="var(--chair)" />
          {[20, 78].map((y, row) => <g key={y}>
            <rect x={x + 7} y={y} width="236" height="50" fill="#000" opacity=".22" />
            {Array.from({ length: 19 }, (_, i) => {
              const n = (i * 7 + row * 5 + x) % 11;
              return n === 4 ? null : <rect key={i} x={x + 10 + i * 12.2} y={y + 10 + (n % 4) * 3} width={8 + (n % 3) * 1.6} height={40 - (n % 4) * 3} rx="1" fill={['#8c4a3f', '#3f6f68', '#c39a4a', '#4c5f86', '#cfc4ae'][n % 5]} opacity=".85" />;
            })}
          </g>)}
        </g>
      ))}
      <rect x="350" y="14" width="180" height="104" rx="4" fill="var(--chair)" /><rect x="358" y="22" width="164" height="88" fill={sky} />
      {night ? <><circle cx="490" cy="44" r="11" fill="#f3ecd2" />{[[380, 36], [410, 58], [452, 34], [470, 74], [392, 86]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.4" fill="#fff" />)}</> : <g fill="#fff" opacity=".8"><ellipse cx="400" cy="46" rx="20" ry="7" /><ellipse cx="412" cy="40" rx="12" ry="7" /><ellipse cx="486" cy="66" rx="17" ry="6" /></g>}
      <path d="M440 22v88M358 66h164" stroke="var(--chair)" strokeWidth="5" />
    </svg>
  );
}
