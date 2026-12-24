import type { Character, LobbyState } from '../lib/lobby';
import { cx } from '../lib/util';

/** Fur, darker fur for ears and paws, and the lighter muzzle. */
const COATS: Record<Character, [string, string, string]> = {
  cat: ['#8f949c', '#747981', '#e9eaec'],
  bear: ['#a5744c', '#83583a', '#e3c39f'],
  rabbit: ['#ece6df', '#d9cdc2', '#ffffff'],
  fox: ['#dd7a3a', '#5a3a2e', '#fbeee2'],
  frog: ['#7fb069', '#5f9150', '#cfe5bd'],
  owl: ['#8b6f5a', '#6b5342', '#e8d8c3'],
};

function Ears({ c }: { c: Character }) {
  const [fur, dark, light] = COATS[c];
  switch (c) {
    case 'cat': case 'fox': return <>
      <path d="M74 62 70 28 98 46Z" fill={fur} /><path d="M126 62 130 28 102 46Z" fill={fur} />
      <path d="M78 52 75 36 89 45Z" fill={c === 'fox' ? dark : '#d9a5a5'} /><path d="M122 52 125 36 111 45Z" fill={c === 'fox' ? dark : '#d9a5a5'} />
    </>;
    case 'bear': return <>
      <circle cx="75" cy="46" r="11" fill={fur} /><circle cx="125" cy="46" r="11" fill={fur} />
      <circle cx="75" cy="46" r="5.5" fill={light} /><circle cx="125" cy="46" r="5.5" fill={light} />
    </>;
    case 'rabbit': return <>
      <ellipse cx="86" cy="25" rx="8.5" ry="25" fill={fur} transform="rotate(-7 86 25)" /><ellipse cx="114" cy="25" rx="8.5" ry="25" fill={fur} transform="rotate(7 114 25)" />
      <ellipse cx="86" cy="27" rx="4" ry="17" fill="#e8b9b5" transform="rotate(-7 86 27)" /><ellipse cx="114" cy="27" rx="4" ry="17" fill="#e8b9b5" transform="rotate(7 114 27)" />
    </>;
    case 'frog': return <><circle cx="82" cy="46" r="13" fill={fur} /><circle cx="118" cy="46" r="13" fill={fur} /></>;
    case 'owl': return <><path d="M71 60 72 34 95 45Z" fill={dark} /><path d="M129 60 128 34 105 45Z" fill={dark} /></>;
  }
}

function Face({ c }: { c: Character }) {
  const [, , light] = COATS[c];
  const eyeY = c === 'frog' ? 46 : 69;
  const [l, r] = c === 'frog' ? [82, 118] : c === 'owl' ? [86, 114] : [87, 113];
  return <>
    {c === 'owl' && <><circle cx="86" cy="69" r="13.5" fill={light} /><circle cx="114" cy="69" r="13.5" fill={light} /></>}
    {c === 'frog' && <><circle cx="82" cy="46" r="8" fill="#fff" /><circle cx="118" cy="46" r="8" fill="#fff" /></>}
    {c === 'fox' && <path d="M68 74C76 72 92 74 100 86 108 74 124 72 132 74 131 94 116 104 100 104S69 94 68 74Z" fill={light} />}
    {(c === 'cat' || c === 'bear' || c === 'rabbit') && <ellipse cx="100" cy="85" rx="14" ry="10" fill={light} />}
    <g className="st-eyes" fill="#2b2624"><ellipse cx={l} cy={eyeY} rx="3.4" ry="4.4" /><ellipse cx={r} cy={eyeY} rx="3.4" ry="4.4" /></g>
    <g className="st-shut" fill="none" stroke="#2b2624" strokeWidth="2.2" strokeLinecap="round"><path d={`M${l - 5} ${eyeY}q5 4.5 10 0`} /><path d={`M${r - 5} ${eyeY}q5 4.5 10 0`} /></g>
    {c === 'owl' ? <path d="M95 75h10l-5 9Z" fill="#e0a526" />
      : c === 'frog' ? <path d="M84 80q16 11 32 0" fill="none" stroke="#3f6a34" strokeWidth="2.2" strokeLinecap="round" />
      : <><ellipse cx="100" cy="80" rx="4" ry="2.9" fill="#3a2c28" /><path d="M94 87q3 3 6 0 3 3 6 0" fill="none" stroke="#3a2c28" strokeWidth="1.8" strokeLinecap="round" /></>}
  </>;
}

/** The part of the long library table in front of one chair, with its reading lamp. */
function Desk({ lit }: { lit: boolean }) {
  return <>
    <rect x="0" y="146" width="220" height="16" fill="var(--desk-top)" />
    <rect x="0" y="161" width="220" height="59" fill="var(--desk)" />
    <rect x="0" y="161" width="220" height="3" fill="#000" opacity=".12" />
    <g className={cx('st-lamp', lit && 'lit')}>
      <path className="st-beam" d="M160 101 118 154H216L208 101Z" fill="url(#lamp-beam)" />
      <ellipse className="st-beam" cx="167" cy="154" rx="50" ry="6" fill="#ffd98a" opacity=".55" />
      <path d="M184 150V88" stroke="#b98d3e" strokeWidth="3.5" /><rect x="170" y="148" width="28" height="5" rx="2.5" fill="#b98d3e" />
      <path d="M157 102c0-11 7-17 16-17h22c9 0 16 6 16 17Z" fill="var(--shade)" /><rect x="157" y="100" width="54" height="3.5" rx="1.75" className="st-bulb" />
    </g>
  </>;
}

export function EmptySeat() {
  return (
    <svg className="student" viewBox="0 0 220 220" aria-hidden>
      <rect x="68" y="92" width="64" height="70" rx="10" fill="var(--chair)" /><rect x="78" y="102" width="44" height="34" rx="6" fill="var(--room)" opacity=".55" />
      <Desk lit={false} />
    </svg>
  );
}

/** Someone at their desk. The pose drives the animation; the delay keeps a full room out of step. */
export function Student({ character, color, pose, delay = 0 }: { character: Character; color: string; pose: LobbyState | 'doze'; delay?: number }) {
  const [fur, dark] = COATS[character];
  const paw = character === 'fox' ? dark : fur;
  return (
    <svg className={cx('student', pose)} viewBox="0 0 220 220" style={{ '--delay': `${-delay}s` } as React.CSSProperties} aria-hidden>
      <defs><linearGradient id="lamp-beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffe3a0" stopOpacity=".75" /><stop offset="1" stopColor="#ffe3a0" stopOpacity=".12" /></linearGradient></defs>
      <rect x="62" y="96" width="76" height="60" rx="10" fill="var(--chair)" />
      <g className="st-body">
        <path d="M58 160c0-38 14-58 42-58s42 20 42 58Z" fill={color} />
        <path d="M84 104q16 12 32 0" fill="none" stroke="#000" strokeOpacity=".16" strokeWidth="5" strokeLinecap="round" />
        <g className="st-head">
          <Ears c={character} />
          <ellipse cx="100" cy="74" rx="33" ry="30" fill={fur} />
          <Face c={character} />
        </g>
      </g>
      <Desk lit={pose === 'study'} />
      {pose === 'doze' ? <>
        <g className="st-z" fill="var(--room-ink)" fontWeight="700"><text x="134" y="58" fontSize="13">z</text><text x="146" y="42" fontSize="17">z</text></g>
      </> : <>
        <g>
          <path d="M66 157 72 143Q86 139 99 144 112 139 126 143L132 157Q114 153 99 158 84 153 66 157Z" fill="#fff" stroke="#cfc9bf" strokeWidth="1" />
          <path d="M99 144V158" stroke="#cfc9bf" />
          <path d="M77 147l15-1M76 151l16-1M106 146l14 1" stroke="#b9c2cc" strokeWidth="1.4" />
          {pose === 'study' && <path className="st-page" d="M99 144Q112 139 126 143L132 157Q114 153 99 158Z" fill="#f4f1ea" stroke="#cfc9bf" />}
        </g>
      </>}
      <ellipse cx="66" cy="153" rx="11" ry="8" fill={paw} />
      {pose === 'break' ? <>
        <g className="st-sip">
          <path d="M112 132h24v17a5 5 0 01-5 5h-14a5 5 0 01-5-5Z" fill="#f3f0ea" /><path d="M136 136c9 0 9 12 0 12" fill="none" stroke="#f3f0ea" strokeWidth="3.5" />
          <g className="st-cool"><g className="st-steam" fill="none" stroke="var(--room-ink)" strokeWidth="2" strokeLinecap="round"><path d="M119 127q-4-5 0-9t0-9" /><path d="M129 127q-4-5 0-9t0-9" /></g></g>
          <ellipse cx="124" cy="149" rx="11" ry="8" fill={paw} />
        </g>
      </> : (
        <g className="st-hand">
          {pose === 'study' && <path d="M119 153 136 124" stroke="#e0a526" strokeWidth="4" strokeLinecap="round" />}
          <ellipse cx="130" cy="150" rx="11" ry="8" fill={paw} />
        </g>
      )}
    </svg>
  );
}
