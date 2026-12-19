import { afterEach, describe, expect, it, vi } from 'vitest';
import { OnlineClient, extrapolate, type RemoteRider } from './client';
import { draftFactor, gapAhead } from './draft';

class FakeSocket {
  static last: FakeSocket;
  readyState = 0;
  sent: string[] = [];
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: () => void;
  constructor(readonly url: string) {
    FakeSocket.last = this;
  }
  send(d: string) { this.sent.push(d); }
  close() { this.readyState = 3; this.onclose?.(); }
  open() { this.readyState = 1; this.onopen?.(); }
  receive(m: unknown) { this.onmessage?.({ data: JSON.stringify(m) }); }
}

afterEach(() => vi.useRealTimers());

const make = () => new OnlineClient('route-fraisier', 'fraisier', { id: 'me12345', name: 'Anthony', color: '#ff5d8f' },
  (u) => new FakeSocket(u) as unknown as WebSocket, { protocol: 'https:', host: 'bikecake.example' } as Location);

describe('Client en ligne', () => {
  it('se présente, reçoit les autres et envoie sa position', () => {
    const c = make();
    const seen: RemoteRider[][] = [];
    c.on('riders', (r) => seen.push(r));
    c.connect();
    const ws = FakeSocket.last;
    expect(ws.url).toBe('wss://bikecake.example/api/room/route-fraisier');
    ws.open();
    expect(JSON.parse(ws.sent[0])).toEqual({ t: 'hello', id: 'me12345', name: 'Anthony', color: '#ff5d8f', routeId: 'fraisier' });
    ws.receive({ t: 'welcome', you: 'me12345', routeId: 'fraisier', riders: [{ id: 'lea0001', name: 'Léa', color: '#4fd1a5', d: 100, v: 9, p: 200, at: 0 }] });
    expect(c.status).toBe('online');
    ws.receive({ t: 's', id: 'lea0001', d: 150, v: 10, p: 220, at: 0 });
    expect(c.riders.get('lea0001')!.d).toBe(150);
    c.sendState(140.123, 9.876, 199.6);
    expect(JSON.parse(ws.sent.at(-1)!)).toEqual({ t: 's', d: 140.1, v: 9.88, p: 200 });
    ws.receive({ t: 'leave', id: 'lea0001' });
    expect(c.riders.size).toBe(0);
    expect(seen.length).toBeGreaterThanOrEqual(3);
    c.disconnect();
  });

  it('se reconnecte après une coupure', () => {
    vi.useFakeTimers();
    const c = make();
    c.connect();
    const first = FakeSocket.last;
    first.open();
    first.receive({ t: 'welcome', you: 'me12345', routeId: 'fraisier', riders: [] });
    first.close();
    expect(c.status).toBe('reconnecting');
    vi.advanceTimersByTime(1100);
    expect(FakeSocket.last).not.toBe(first);
    FakeSocket.last.open();
    FakeSocket.last.receive({ t: 'welcome', you: 'me12345', routeId: 'fraisier', riders: [] });
    expect(c.status).toBe('online');
    c.disconnect();
  });

  it('montre le refus du serveur sans boucler', () => {
    vi.useFakeTimers();
    const c = make();
    const statuses: string[] = [];
    c.on('status', (s) => statuses.push(`${s.status}${s.message ? `:${s.message}` : ''}`));
    c.connect();
    FakeSocket.last.open();
    FakeSocket.last.receive({ t: 'error', code: 'route', routeId: 'macaron' });
    FakeSocket.last.close();
    vi.advanceTimersByTime(20_000);
    expect(statuses.at(-1)).toMatch(/error:cette sortie roule sur une autre route \(macaron\)/);
  });

  it('extrapole la position entre deux messages', () => {
    expect(extrapolate({ id: 'x', name: '', color: '', d: 100, v: 10, p: 0, at: 1000 }, 1500)).toBe(105);
    expect(extrapolate({ id: 'x', name: '', color: '', d: 100, v: 10, p: 0, at: 0 }, 60_000)).toBe(130);
  });
});

describe('Aspiration', () => {
  const L = 10_000;
  it('écart sur une boucle', () => {
    expect(gapAhead(100, 105, L)).toBe(5);
    expect(gapAhead(9998, 3, L)).toBe(5);
    expect(gapAhead(105, 100, L)).toBe(-5);
  });
  it('30 % juste derrière, rien au-delà de 12 m ni devant', () => {
    expect(draftFactor(100, [{ id: 'a', name: 'A', d: 101 }], L).factor).toBeCloseTo(0.7, 5);
    expect(draftFactor(100, [{ id: 'a', name: 'A', d: 106.5 }], L).factor).toBeCloseTo(0.85, 5);
    expect(draftFactor(100, [{ id: 'a', name: 'A', d: 113 }], L).factor).toBe(1);
    expect(draftFactor(100, [{ id: 'a', name: 'A', d: 95 }], L).factor).toBe(1);
  });
  it('prend le plus proche devant', () => {
    const r = draftFactor(100, [{ id: 'a', name: 'A', d: 110 }, { id: 'b', name: 'B', d: 103 }], L);
    expect(r.leader!.name).toBe('B');
    expect(r.gapM).toBe(3);
  });
});
