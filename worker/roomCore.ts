// Logique d'une salle de sortie en ligne, sans dépendance à Cloudflare (testée dans roomCore.test.ts).

export const MAX_RIDERS = 50;
export const MAX_MESSAGE_BYTES = 512;
export const COLORS = ['#ff5d8f', '#4fd1a5', '#6cb8ff', '#ffb347', '#c792ea', '#ffe3b3'];

export interface Rider {
  id: string;
  name: string;
  color: string;
  routeId: string;
  d: number;
  v: number;
  p: number;
  at: number;
}

export type Incoming =
  | { t: 'hello'; id: string; name: string; color: string; routeId: string }
  | { t: 's'; d: number; v: number; p: number };

export type Outgoing =
  | { t: 'welcome'; you: string; routeId: string; riders: Rider[] }
  | { t: 'join'; rider: Rider }
  | { t: 's'; id: string; d: number; v: number; p: number; at: number }
  | { t: 'leave'; id: string }
  | { t: 'error'; code: 'route' | 'full' | 'bad'; routeId?: string; message: string };

const clean = (s: unknown, max: number) =>
  String(s ?? '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, max);

const finite = (x: unknown, lo: number, hi: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : null);

export function parseIncoming(raw: string | ArrayBuffer): Incoming | null {
  if (typeof raw !== 'string' || raw.length > MAX_MESSAGE_BYTES) return null;
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (m?.t === 'hello') {
    const id = clean(m.id, 40);
    const routeId = clean(m.routeId, 60);
    if (!/^[\w-]{6,40}$/.test(id) || !routeId) return null;
    const color = COLORS.includes(String(m.color)) ? String(m.color) : COLORS[0];
    return { t: 'hello', id, name: clean(m.name, 20) || 'Cycliste', color, routeId };
  }
  if (m?.t === 's') {
    const d = finite(m.d, 0, 1e7);
    const v = finite(m.v, 0, 40);
    const p = finite(m.p, 0, 3000);
    if (d === null || v === null || p === null) return null;
    return { t: 's', d, v, p: Math.round(p) };
  }
  return null;
}

/**
 * Applique un message d'un cycliste. `riders` : les cyclistes déjà présents (sans celui-ci s'il arrive).
 * Renvoie ce qu'il faut envoyer : à lui (`reply`), aux autres (`broadcast`), et s'il faut le refuser.
 */
export function handle(
  msg: Incoming,
  self: Rider | null,
  riders: Rider[],
  now: number,
): { self: Rider | null; reply?: Outgoing; broadcast?: Outgoing; reject?: boolean } {
  if (msg.t === 'hello') {
    const others = riders.filter((r) => r.id !== msg.id);
    const roomRoute = others[0]?.routeId;
    if (roomRoute && roomRoute !== msg.routeId) {
      return { self: null, reject: true, reply: { t: 'error', code: 'route', routeId: roomRoute, message: 'cette sortie roule sur une autre route' } };
    }
    if (others.length >= MAX_RIDERS) return { self: null, reject: true, reply: { t: 'error', code: 'full', message: 'sortie complète' } };
    const rider: Rider = { id: msg.id, name: msg.name, color: msg.color, routeId: msg.routeId, d: 0, v: 0, p: 0, at: now };
    return { self: rider, reply: { t: 'welcome', you: rider.id, routeId: msg.routeId, riders: others }, broadcast: { t: 'join', rider } };
  }
  if (!self) return { self, reply: { t: 'error', code: 'bad', message: 'dites bonjour d’abord' } };
  const next = { ...self, d: msg.d, v: msg.v, p: msg.p, at: now };
  return { self: next, broadcast: { t: 's', id: self.id, d: msg.d, v: msg.v, p: msg.p, at: now } };
}
