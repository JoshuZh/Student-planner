import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { useStore } from '../store';
import { useUI } from '../ui';
import { Icon } from '../components/Icon';
import { ensureCourse } from '../actions';
import { addDays, dayKey, fmtTime, sameDay, startOfDay, startOfWeek } from '../lib/date';
import { classKind, classesOn, courseCode, layoutDay, nextClassDay, toHHMM, toMin } from '../lib/classes';
import { UNSW_TERMS, applyOffers, chooseOption, coursesToFill, distinctOptions, fetchOffer, guessTerm, isUnswCode, termLabel } from '../lib/unsw';
import { cx, uid } from '../lib/util';
import type { CalEvent, ClassSlot, OfferOption, State } from '../types';

const HOUR = 52;
const KINDS = ['Lecture', 'Tutorial', 'Lab', 'Seminar', 'Workshop', 'Other'];
const minutes = (iso: string) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };

/** Look up class times for courses and put them on the timetable. Returns what could not be found. */
export async function fillFromUnsw(courses: { id?: string; code: string }[], term: string, year: number, update: (fn: (s: State) => State) => void) {
  const errors: string[] = [];
  const found = (await Promise.all(courses.map(async (c) => {
    try { return { ...c, offer: await fetchOffer(c.code, term, year) }; } catch (e) { errors.push((e as Error).message); return undefined; }
  }))).filter((x) => !!x);
  if (found.length) {
    update((s) => {
      let next = s;
      const list = found.map((f) => {
        const [s2, id] = f.id && next.courses.some((c) => c.id === f.id) ? [next, f.id] : ensureCourse(next, f.code);
        next = s2;
        return { courseId: id!, offer: f.offer };
      });
      return applyOffers(next, list);
    });
  }
  return { filled: found.length, errors };
}

type Editing = { slot: ClassSlot; isNew: boolean } | null;

export function Timetable() {
  const { state, update } = useStore();
  const { toast } = useUI();
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [editing, setEditing] = useState<Editing>(null);
  const [picking, setPicking] = useState<{ courseId: string; activity: string } | null>(null);
  const [details, setDetails] = useState<CalEvent | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const i = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(i); }, []);
  useEffect(() => {
    if (!picking) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setPicking(null); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [picking]);

  const weekStart = startOfWeek(cursor, state.settings.weekStartsMonday);
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((date) => ({ date, items: classesOn(state, date) }));

  const offer = picking ? state.offers[picking.courseId] : undefined;
  const chosenId = state.classes.find((c) => c.courseId === picking?.courseId && c.option?.activity === picking?.activity)?.option?.id;
  const ghosts = picking && offer ? distinctOptions(offer.options.filter((o) => o.activity === picking.activity)).filter((o) => !sameTimes(o, offer.options.find((x) => x.id === chosenId))) : [];
  const ghostTimes = ghosts.flatMap((o) => o.times);

  const days = week.filter(({ date, items }) => ![0, 6].includes(date.getDay()) || items.length > 0 || ghostTimes.some((t) => t.day === date.getDay()));
  const all = week.flatMap((d) => d.items);
  const starts = [...all.map((e) => minutes(e.start)), ...ghostTimes.map((t) => toMin(t.start))];
  const ends = [...all.map((e) => endMin(e)), ...ghostTimes.map((t) => toMin(t.end))];
  const h0 = Math.floor(Math.min(9 * 60, ...starts) / 60), h1 = Math.ceil(Math.max(17 * 60, ...ends) / 60);
  const hours = Array.from({ length: h1 - h0 }, (_, i) => h0 + i);

  const next = all.length ? undefined : nextClassDay(state, addDays(weekStart, 7));
  const hasAny = state.classes.length > 0 || all.length > 0 || !!next;
  const color = (e: { courseId?: string; feedId?: string }) => state.courses.find((c) => c.id === e.courseId)?.color ?? state.feeds.find((f) => f.id === e.feedId)?.color ?? 'var(--accent)';
  const onScreen = state.courses.filter((c) => all.some((e) => e.courseId === c.id));

  const newSlot = (p: Partial<ClassSlot> = {}) => setEditing({ isNew: true, slot: { id: uid(), kind: 'Lecture', day: 1, start: '09:00', end: '10:00', courseId: state.courses[0]?.id, ...p } });
  const choose = (o: OfferOption) => {
    if (!picking) return;
    update((s) => chooseOption(s, picking.courseId, o));
    setPicking(null);
    toast(`Moved ${offer?.code} ${o.activity}`, true);
  };
  const open = (e: CalEvent) => {
    const slot = state.classes.find((s) => s.id === e.slotId);
    if (slot?.option && slot.courseId && state.offers[slot.courseId]) setPicking({ courseId: slot.courseId, activity: slot.option.activity });
    else if (slot) setEditing({ slot, isNew: false });
    else setDetails(e);
  };
  const removePicked = () => {
    if (!picking) return;
    update((s) => ({ ...s, classes: s.classes.filter((c) => !(c.courseId === picking.courseId && c.option?.activity === picking.activity)) }));
    setPicking(null);
    toast(`Removed ${offer?.code} ${picking.activity}`, true);
  };

  return (
    <div className="page wide">
      <div className="cal-head">
        <h1>Timetable</h1>
        <span className="muted">{weekStart.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – {addDays(weekStart, 6).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
        <span className="spacer" />
        <button className="icon-btn" onClick={() => setCursor(addDays(cursor, -7))} aria-label="Previous week"><Icon name="left" /></button>
        <button className="btn outline" onClick={() => setCursor(startOfDay(new Date()))}>This week</button>
        <button className="icon-btn" onClick={() => setCursor(addDays(cursor, 7))} aria-label="Next week"><Icon name="right" /></button>
        <button className="btn primary" onClick={() => newSlot()}><Icon name="plus" size={14} /> Add class</button>
      </div>

      {!hasAny && (
        <div className="card">
          <div style={{ fontWeight: 600, marginBottom: 4 }}>Fill your timetable</div>
          <div className="small muted">Connect your university timetable or Outlook calendar and your courses and classes appear here on their own. At UNSW, you can also look classes up by course code below. For anything else, click a time on the grid.</div>
          <a className="btn outline" style={{ marginTop: 10 }} href="#/integrations">Connect a calendar</a>
        </div>
      )}
      {next && (
        <div className="notice"><span>No classes this week. The next ones start {next.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}.</span>
          <button className="btn outline" onClick={() => setCursor(next)}>Go to that week</button></div>
      )}
      {picking && offer && (
        <div className="notice" role="status">
          <span><b>{offer.code} {picking.activity}</b>: {ghosts.length ? 'click a dashed time to move it there, or drag the class.' : 'this is the only time available.'}</span>
          <span className="spacer" />
          <button className="btn danger" onClick={removePicked}>Remove</button>
          <button className="btn outline" onClick={() => setPicking(null)}>Done</button>
        </div>
      )}

      <div className="tt-scroll">
        <div className="tt" style={{ gridTemplateColumns: `48px repeat(${days.length}, minmax(0, 1fr))`, minWidth: 48 + days.length * 104 }}>
          <div className="tt-corner" />
          {days.map(({ date }) => (
            <div key={dayKey(date)} className={cx('tt-day', sameDay(date, now) && 'today')}>
              {date.toLocaleDateString(undefined, { weekday: 'short' })} <span>{date.getDate()}</span>
            </div>
          ))}
          <div className="tt-hours" style={{ height: hours.length * HOUR }}>
            {hours.map((h) => <div key={h} style={{ height: HOUR }}><span>{new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' })}</span></div>)}
          </div>
          {days.map(({ date, items }) => {
            const day = date.getDay();
            const placed = layoutDay(items.map((e) => ({ e, startMin: minutes(e.start), endMin: endMin(e) })));
            const pos = (a: number, b: number): CSSProperties => ({ top: ((a - h0 * 60) / 60) * HOUR + 1, height: Math.max(22, ((b - a) / 60) * HOUR - 2) });
            return (
              <div key={dayKey(date)} className="tt-col" style={{ height: hours.length * HOUR, backgroundSize: `100% ${HOUR}px` }}
                onClick={(ev) => {
                  if (picking) { setPicking(null); return; }
                  const y = ev.clientY - ev.currentTarget.getBoundingClientRect().top;
                  const m = h0 * 60 + Math.floor((y / HOUR) * 2) * 30;
                  newSlot({ day, start: toHHMM(m), end: toHHMM(Math.min(m + 60, 23 * 60 + 59)) });
                }}>
                {sameDay(date, now) && minutes(now.toISOString()) >= h0 * 60 && minutes(now.toISOString()) <= h1 * 60 && <div className="tt-now" style={{ top: ((minutes(now.toISOString()) - h0 * 60) / 60) * HOUR }} />}
                {placed.map(({ item: { e, startMin, endMin: end }, lane, lanes }) => {
                  const slot = state.classes.find((s) => s.id === e.slotId);
                  const picked = !!picking && slot?.courseId === picking.courseId && slot.option?.activity === picking.activity;
                  const course = state.courses.find((c) => c.id === e.courseId);
                  const kind = slot?.kind ?? classKind(e.title);
                  return (
                    <button key={e.id} className={cx('tt-block', picked && 'picked', !!picking && !picked && 'dim', lanes > 1 && 'clash')}
                      style={{ ...pos(startMin, end), left: `calc(${(lane / lanes) * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)`, ['--c' as string]: color(e) }}
                      draggable={!!slot?.option} onDragStart={(ev) => { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', e.title); setTimeout(() => open(e)); }}
                      onClick={(ev) => { ev.stopPropagation(); open(e); }}
                      title={`${e.title} · ${fmtTime(new Date(e.start))} – ${fmtTime(new Date(e.end!))}${e.location ? ' · ' + e.location : ''}${lanes > 1 ? ' · clashes with another class' : ''}`}>
                      <b>{course && kind ? course.name : e.title}</b>
                      {course && kind && <span>{kind}</span>}
                      <span className="t">{fmtTime(new Date(e.start))}</span>
                      {e.location && <span className="t">{e.location}</span>}
                    </button>
                  );
                })}
                {ghosts.flatMap((o) => o.times.filter((t) => t.day === day).map((t, i) => (
                  <button key={o.id + i} className="tt-block ghost" style={{ ...pos(toMin(t.start), toMin(t.end)), left: 2, right: 2, ['--c' as string]: color({ courseId: picking!.courseId }) }}
                    onClick={(ev) => { ev.stopPropagation(); choose(o); }}
                    onDragOver={(ev) => ev.preventDefault()} onDrop={(ev) => { ev.preventDefault(); choose(o); }}>
                    <span className="t">{fmtTime(new Date(2000, 0, 1, 0, toMin(t.start)))}{o.times.length > 1 ? ` (1 of ${o.times.length})` : ''}</span>{o.full && <span className="t">Full</span>}
                  </button>
                )))}
              </div>
            );
          })}
        </div>
      </div>

      {onScreen.length > 0 && (
        <div className="row small muted" style={{ marginTop: 10, gap: 14 }}>
          {onScreen.map((c) => <a key={c.id} className="row" style={{ gap: 6, color: 'inherit', textDecoration: 'none' }} href={`#/course/${c.id}`}><span className="dot" style={{ background: c.color }} />{c.name}</a>)}
        </div>
      )}
      <UnswFill onFilled={(from) => { if (from) setCursor(from); }} />

      {editing && <ClassForm key={editing.slot.id} editing={editing} close={() => setEditing(null)} />}
      {details && <EventDetails e={details} close={() => setDetails(null)} />}
    </div>
  );
}

const endMin = (e: CalEvent) => (sameDay(new Date(e.start), new Date(e.end!)) ? minutes(e.end!) : 24 * 60);
const sameTimes = (a: OfferOption, b?: OfferOption) => !!b && JSON.stringify(a.times.map((t) => [t.day, t.start, t.end])) === JSON.stringify(b.times.map((t) => [t.day, t.start, t.end]));

function UnswFill({ onFilled }: { onFilled: (d?: Date) => void }) {
  const { state, update, getState } = useStore();
  const { toast } = useUI();
  const [pick, setPick] = useState(() => state.settings.unsw ?? guessTerm());
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const auto = !!state.settings.unsw;
  const todo = coursesToFill(state, pick.term, pick.year);
  const y = new Date().getFullYear();

  const setTerm = (p: typeof pick) => { setPick(p); if (auto) update((s) => ({ ...s, settings: { ...s.settings, unsw: p } })); };
  const fill = async (list: { id?: string; code: string }[]) => {
    setBusy(true); setError('');
    const r = await fillFromUnsw(list, pick.term, pick.year, update);
    setBusy(false);
    setError(r.errors.join('. '));
    if (r.filled) {
      toast(`Added ${r.filled} ${r.filled === 1 ? 'course' : 'courses'} to your timetable`, true);
      setTimeout(() => {
        const s = getState(), offer = Object.values(s.offers).find((o) => o.term === pick.term && o.year === pick.year && o.from);
        const start = offer?.from ? new Date(`${offer.from}T00:00`) : undefined;
        onFilled(start && start > new Date() ? nextClassDay(s, start) : undefined);
      }, 100);
    }
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    const c = courseCode(code.toUpperCase());
    if (!isUnswCode(c)) { setError('Use a UNSW course code such as COMP1511'); return; }
    const known = state.courses.find((x) => courseCode(x.name) === c);
    setCode('');
    fill([{ id: known?.id, code: c }]);
  };

  return (
    <>
      <h2>UNSW class times</h2>
      <div className="hint" style={{ marginBottom: 10 }}>Looks up every class a course runs, picks times that clash as little as possible around what's already there, and lets you swap to the ones you're enrolled in. Clashes are outlined in red. Uses the same public data as Notangles.</div>
      <form className="row" onSubmit={add}>
        <select className="input" style={{ width: 'auto' }} aria-label="Term" value={`${pick.term} ${pick.year}`} onChange={(e) => { const [term, year] = e.target.value.split(' '); setTerm({ term, year: Number(year) }); }}>
          {[y, y + 1].flatMap((yr) => UNSW_TERMS.map((t) => <option key={t + yr} value={`${t} ${yr}`}>{t === 'U1' ? 'Summer' : t} {yr}</option>))}
        </select>
        <input className="input" style={{ width: 170 }} placeholder="Course code" aria-label="Course code" value={code} onChange={(e) => setCode(e.target.value)} />
        <button className="btn outline" disabled={busy || !code.trim()}>{busy ? 'Looking up…' : 'Add course'}</button>
        {todo.length > 0 && <button type="button" className="btn primary" disabled={busy} onClick={() => fill(todo.map((c) => ({ id: c.id, code: courseCode(c.name)! })))}>Fill in {todo.map((c) => courseCode(c.name)).join(', ')}</button>}
      </form>
      <label className="row small" style={{ marginTop: 10 }}>
        <input type="checkbox" checked={auto} onChange={(e) => update((s) => ({ ...s, settings: { ...s.settings, unsw: e.target.checked ? pick : undefined } }))} />
        Fill in new courses automatically when a connected account adds them
      </label>
      {error && <div className="err" role="alert" style={{ marginTop: 6 }}>{error}</div>}
      {Object.entries(state.offers).filter(([id]) => state.classes.some((c) => c.courseId === id && c.option)).map(([id, o]) => (
        <div key={id} className="row small muted" style={{ marginTop: 6 }}>
          <span className="dot" style={{ background: state.courses.find((c) => c.id === id)?.color }} />
          <span>{o.code} {o.name} · {termLabel(o)}</span>
          <button className="icon-btn" style={{ width: 22, height: 22 }} aria-label={`Take ${o.code} off the timetable`} title="Take off the timetable" onClick={() => {
            update((s) => ({ ...s, classes: s.classes.filter((c) => !(c.courseId === id && c.option)) }));
            toast(`Took ${o.code} off the timetable`, true);
          }}><Icon name="x" size={13} /></button>
        </div>
      ))}
    </>
  );
}

function Modal({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return (
    <dialog ref={ref} className="modal" aria-label={title} onClose={close} onMouseDown={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="modal-in">
        <div className="row" style={{ marginBottom: 14 }}><b style={{ fontSize: 16 }}>{title}</b><span className="spacer" /><button type="button" className="icon-btn" aria-label="Close" onClick={() => ref.current?.close()}><Icon name="x" /></button></div>
        {children}
      </div>
    </dialog>
  );
}

function EventDetails({ e, close }: { e: CalEvent; close: () => void }) {
  const { state } = useStore();
  const feed = state.feeds.find((f) => f.id === e.feedId);
  return (
    <Modal title={e.title} close={close}>
      <div>{new Date(e.start).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}, {fmtTime(new Date(e.start))} – {fmtTime(new Date(e.end!))}</div>
      {e.location && <div className="muted">{e.location}</div>}
      {e.description && <div className="small muted" style={{ marginTop: 10, whiteSpace: 'pre-wrap', maxHeight: 200, overflowY: 'auto' }}>{e.description}</div>}
      <div className="hint" style={{ margin: '14px 0 0' }}>{feed ? `From ${feed.name}. Changes made there show up here.` : 'From your calendar.'}</div>
      {e.url && /^https?:/i.test(e.url) && <a className="btn outline" style={{ marginTop: 10 }} href={e.url} target="_blank" rel="noreferrer">Open</a>}
    </Modal>
  );
}

function ClassForm({ editing, close }: { editing: NonNullable<Editing>; close: () => void }) {
  const { state, update } = useStore();
  const { toast } = useUI();
  const [s, setS] = useState(editing.slot);
  const [course, setCourse] = useState(state.courses.find((c) => c.id === editing.slot.courseId)?.name ?? '');
  const [error, setError] = useState('');
  const set = (p: Partial<ClassSlot>) => setS((x) => ({ ...x, ...p }));
  const order = state.settings.weekStartsMonday ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!course.trim()) return setError('Give the class a course name');
    if (!s.start || !s.end || toMin(s.end) <= toMin(s.start)) return setError('The end time must be after the start time');
    if (s.from && s.to && s.to < s.from) return setError('The last day must be after the first day');
    update((st) => {
      const [s2, courseId] = ensureCourse(st, course.trim());
      const slot: ClassSlot = { ...s, courseId, location: s.location?.trim() || undefined, from: s.from || undefined, to: s.to || undefined };
      return { ...s2, classes: editing.isNew ? [...s2.classes, slot] : s2.classes.map((c) => (c.id === slot.id ? slot : c)) };
    });
    toast(editing.isNew ? `Added ${course.trim()} ${s.kind}` : 'Class updated', true);
    close();
  };

  return (
    <Modal title={editing.isNew ? 'Add class' : 'Edit class'} close={close}>
      <form onSubmit={save}>
        <label className="field">Course<input className="input" list="tt-courses" autoFocus={editing.isNew} value={course} onChange={(e) => setCourse(e.target.value)} placeholder="e.g. MATH201" /></label>
        <datalist id="tt-courses">{state.courses.map((c) => <option key={c.id} value={c.name} />)}</datalist>
        <div className="form2">
          <label className="field">Type<select className="input" value={s.kind} onChange={(e) => set({ kind: e.target.value })}>{[...new Set([...KINDS, s.kind])].map((k) => <option key={k}>{k}</option>)}</select></label>
          <label className="field">Day<select className="input" value={s.day} onChange={(e) => set({ day: Number(e.target.value) })}>{order.map((d) => <option key={d} value={d}>{new Date(2023, 0, 1 + d).toLocaleDateString(undefined, { weekday: 'long' })}</option>)}</select></label>
          <label className="field">Starts<input className="input" type="time" required value={s.start} onChange={(e) => set({ start: e.target.value })} /></label>
          <label className="field">Ends<input className="input" type="time" required value={s.end} onChange={(e) => set({ end: e.target.value })} /></label>
          <label className="field">First day (optional)<input className="input" type="date" value={s.from ?? ''} onChange={(e) => set({ from: e.target.value })} /></label>
          <label className="field">Last day (optional)<input className="input" type="date" value={s.to ?? ''} onChange={(e) => set({ to: e.target.value })} /></label>
        </div>
        <label className="field">Location (optional)<input className="input" value={s.location ?? ''} onChange={(e) => set({ location: e.target.value })} /></label>
        {error && <div className="err" role="alert" style={{ marginBottom: 10 }}>{error}</div>}
        <div className="row">
          <span className="hint" style={{ margin: 0 }}>Repeats every week.</span><span className="spacer" />
          {!editing.isNew && <button type="button" className="btn danger" onClick={() => { update((st) => ({ ...st, classes: st.classes.filter((c) => c.id !== s.id) })); toast('Class removed', true); close(); }}>Remove</button>}
          <button className="btn primary">{editing.isNew ? 'Add class' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}
