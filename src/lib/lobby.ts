export type LobbyState = 'study' | 'break' | 'idle';
export type Character = 'cat' | 'bear' | 'rabbit' | 'fox' | 'frog' | 'owl';
export type CheerKind = 'wave' | 'keepgoing' | 'nice' | 'tea' | 'invite';

export interface Profile { name: string; character: Character; color: string }
export interface Member extends Profile {
  id: string;
  state: LobbyState;
  note: string;
  /** Local clock times, worked out from the durations the server sends so clocks needn't agree. */
  endsAt: number;
  since: number;
}
export interface Cheer { from: string; to: string | null; kind: CheerKind }

export const CHARACTERS: Character[] = ['cat', 'bear', 'rabbit', 'fox', 'frog', 'owl'];
export const JUMPERS = ['#2383e2', '#d9534f', '#e0a526', '#0f7b6c', '#8a63d2', '#d6638f'];

export const CHEERS: Record<CheerKind, { label: string; bubble: string }> = {
  wave: { label: 'Wave', bubble: '👋 Hi!' },
  keepgoing: { label: 'Keep going', bubble: '💪 Keep going!' },
  nice: { label: 'Nice work', bubble: '👏 Nice work!' },
  tea: { label: 'Tea break?', bubble: '☕ Tea break?' },
  invite: { label: 'Study with me', bubble: '📖 Study with me?' },
};

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map((n) => LETTERS[n % LETTERS.length]).join('');

/** Room code from whatever was typed or pasted: a code in any case, or a whole invite link. */
export function parseCode(text: string): string | null {
  const link = /#\/?lobby\/([^/?\s]+)/i.exec(text);
  const code = (link ? link[1] : text).replace(/[\s-]/g, '').toUpperCase();
  return /^[A-HJ-NP-Z2-9]{6}$/.test(code) ? code : null;
}

type Wire = Omit<Member, 'endsAt' | 'since'> & { left: number; since: number };
export const fromWire = ({ left, since, ...m }: Wire, now = Date.now()): Member => ({ ...m, endsAt: left ? now + left : 0, since: now - since });

const DOZE_AFTER = 5 * 60_000;
/** What the character is doing. Sitting idle for a while sends it to sleep. */
export const pose = (m: Pick<Member, 'state' | 'since'>, now = Date.now()) => (m.state === 'idle' && now - m.since > DOZE_AFTER ? 'doze' : m.state);

export function describe(m: Member, now = Date.now()): string {
  const min = Math.max(1, Math.round((m.endsAt - now) / 60_000));
  if (m.state === 'study') return `Studying, ${min} min left`;
  if (m.state === 'break') return `On a break, ${min} min left`;
  return pose(m, now) === 'doze' ? 'Dozing off' : 'Just sitting';
}

/** Whether an invite link would open on someone else's device. */
export const isLocalHost = (host: string) => /^(localhost|127\.|\[?::1)/.test(host);

export const seatsFor = (people: number, max: number) => Math.min(max, Math.max(4, Math.ceil((people + 1) / 4) * 4));
