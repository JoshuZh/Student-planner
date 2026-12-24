import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module
import { handleApi } from '../../proxy.mjs';
import { describe as say, fromWire, newCode, parseCode, pose, seatsFor } from './lobby';

let server: Server, base: string;
const open: AbortController[] = [];

beforeAll(async () => {
  server = createServer((req, res) => { if (!handleApi(req, res)) res.writeHead(404).end(); });
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://localhost:${(server.address() as AddressInfo).port}/api/lobby`;
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.abort());
  await new Promise((r) => setTimeout(r, 30));
});
afterAll(() => { server.closeAllConnections(); server.close(); });

/** A browser sitting in a room: collects every event it is sent. */
async function sit(room: string, name = 'Mia') {
  const ctl = new AbortController();
  open.push(ctl);
  const events: { event: string; data: any }[] = [];
  const r = await fetch(`${base}/stream?${new URLSearchParams({ room, name, character: 'fox', color: '#0f7b6c' })}`, { signal: ctl.signal });
  void (async () => {
    let buf = '';
    const dec = new TextDecoder();
    try {
      for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) {
        buf += dec.decode(c, { stream: true });
        const parts = buf.split('\n\n');
        buf = parts.pop()!;
        for (const p of parts) {
          const m = /^event: (.*)\ndata: (.*)$/s.exec(p);
          if (m) events.push({ event: m[1], data: JSON.parse(m[2]) });
        }
      }
    } catch { /* left */ }
  })();
  const last = (event: string) => events.filter((e) => e.event === event).at(-1)?.data;
  await expect.poll(() => events.length).toBeGreaterThan(0);
  const act = (body: object) => fetch(`${base}/act`, { method: 'POST', body: JSON.stringify({ key: last('hello')?.key, ...body }) }).then((x) => x.status);
  return { status: r.status, last, act, leave: () => ctl.abort(), names: () => last('room')?.members.map((m: any) => m.name) };
}
const studying = { type: 'status', state: 'study', left: 600_000, name: 'Mia', character: 'fox', color: '#0f7b6c', note: 'Essay' };

describe('lobby server', () => {
  it('shows friends in the same room to each other, and only them', async () => {
    const a = await sit('AAAAAA', 'Mia'), b = await sit('AAAAAA', 'Leo'), c = await sit('BBBBBB', 'Zed');
    await expect.poll(a.names).toEqual(['Mia', 'Leo']);
    expect(c.names()).toEqual(['Zed']);
    b.leave();
    await expect.poll(a.names).toEqual(['Mia']);
  });

  it('shares status, and never shares the key that lets you act', async () => {
    const a = await sit('AAAAAA'), b = await sit('AAAAAA', 'Leo');
    expect(await a.act(studying)).toBe(200);
    await expect.poll(() => b.last('room').members[0]).toMatchObject({ state: 'study', note: 'Essay' });
    expect(b.last('room').members[0].left).toBeGreaterThan(590_000);
    expect(JSON.stringify(b.last('room'))).not.toContain(a.last('hello').key);
    expect(await b.act({ ...studying, key: a.last('hello').id })).toBe(410);
  });

  it('keeps notes private in the open lobby', async () => {
    const a = await sit('open'), b = await sit('open', 'Leo');
    await a.act(studying);
    await expect.poll(() => b.last('room').members[0].state).toBe('study');
    expect(b.last('room').members[0].note).toBe('');
    expect(await fetch(`${base}/open`).then((r) => r.json())).toEqual({ here: 2 });
  });

  it('delivers cheers, rejects unknown ones, and limits spam', async () => {
    const a = await sit('AAAAAA'), b = await sit('AAAAAA', 'Leo');
    expect(await a.act({ type: 'cheer', kind: 'keepgoing', to: b.last('hello').id })).toBe(200);
    await expect.poll(() => b.last('cheer')).toEqual({ from: a.last('hello').id, to: b.last('hello').id, kind: 'keepgoing' });
    expect(await a.act({ type: 'cheer', kind: 'free text' })).toBe(400);
    expect(await a.act({ type: 'cheer', kind: 'wave', to: 'nobody' })).toBe(404);
    const spam = await Promise.all(Array.from({ length: 30 }, () => a.act({ type: 'cheer', kind: 'wave' })));
    expect(spam).toContain(429);
  });

  it('turns people away from a full room but opens another table in the open lobby', async () => {
    for (let i = 0; i < 8; i++) await sit('AAAAAA', `P${i}`);
    expect((await sit('AAAAAA', 'Late')).last('full')).toEqual({});
    for (let i = 0; i < 12; i++) await sit('open', `P${i}`);
    expect((await sit('open', 'Late')).names()).toEqual(['Late']);
  });

  it('rejects bad codes and tidies names', async () => {
    expect((await fetch(`${base}/stream?room=nope`)).status).toBe(400);
    expect((await sit('AAAAAA', `  a\n\nb${'x'.repeat(50)}`)).names()[0]).toBe(`a b${'x'.repeat(17)}`);
    expect((await sit('BBBBBB', ' ')).names()).toEqual(['Guest']);
  });
});

describe('lobby helpers', () => {
  it('reads codes from text and invite links', () => {
    const code = newCode();
    expect(parseCode(code)).toBe(code);
    expect(parseCode(' abc-234 ')).toBe('ABC234');
    expect(parseCode('https://x.dev/#/lobby/ABC234')).toBe('ABC234');
    expect(parseCode('ABC10O')).toBeNull();
    expect(parseCode('open')).toBeNull();
  });
  it('dozes only after sitting idle for a while', () => {
    expect(pose({ state: 'idle', since: 0 }, 60_000)).toBe('idle');
    expect(pose({ state: 'idle', since: 0 }, 301_000)).toBe('doze');
    expect(pose({ state: 'study', since: 0 }, 9e9)).toBe('study');
  });
  it('rounds the time left to the nearest minute, never to zero', () => {
    const m = { state: 'break', since: 0 } as never as Parameters<typeof say>[0];
    expect(say({ ...m, endsAt: 303_000 }, 0)).toBe('On a break, 5 min left');
    expect(say({ ...m, endsAt: 9_000 }, 0)).toBe('On a break, 1 min left');
  });
  it('turns durations into local times and always leaves a free seat', () => {
    expect(fromWire({ left: 5, since: 10, state: 'study' } as never, 100)).toMatchObject({ endsAt: 105, since: 90 });
    expect([seatsFor(1, 8), seatsFor(4, 8), seatsFor(8, 8)]).toEqual([4, 8, 8]);
  });
});
