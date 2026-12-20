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

export interface RaceInfo {
  id: string;
  name: string;
  routeId: string;
  laps: number;
  startAt: number;
  by: string;
}

export interface ServerResult {
  id: string;
  name: string;
  color: string;
  timeS: number;
  avgW?: number;
  wkg?: number;
}

export type Incoming =
  | { t: 'hello'; id: string; name: string; color: string; routeId: string }
  | { t: 's'; d: number; v: number; p: number }
  | { t: 'race'; laps: number; startAt: number; name: string }
  | { t: 'finish'; raceId: string; timeS: number; distanceM: number; avgW?: number; wkg?: number };

export type Outgoing =
  | { t: 'welcome'; you: string; routeId: string; riders: Rider[]; now: number; race?: RaceInfo; results?: ServerResult[] }
  | { t: 'race'; race: RaceInfo }
  | { t: 'results'; raceId: string; results: ServerResult[] }
  | { t: 'join'; rider: Rider }
  | { t: 's'; id: string; d: number; v: number; p: number; at: number }
  | { t: 'leave'; id: string }
  | { t: 'error'; code: 'route' | 'full' | 'bad' | 'race'; routeId?: string; message: string };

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
  if (m?.t === 'race') {
    // 0 tour : départ groupé d'une sortie (salon), sans classement ; 1 à 10 : course
    const laps = finite(m.laps, 0, 10);
    const startAt = finite(m.startAt, 0, 1e14);
    if (laps === null || startAt === null) return null;
    return { t: 'race', laps: Math.round(laps), startAt: Math.round(startAt), name: clean(m.name, 40) || (Math.round(laps) === 0 ? 'Sortie de groupe' : 'Course') };
  }
  if (m?.t === 'finish') {
    const raceId = clean(m.raceId, 60);
    const timeS = finite(m.timeS, 1, 6 * 3600);
    const distanceM = finite(m.distanceM, 100, 300_000);
    if (!/^[\w-]{3,60}$/.test(raceId) || timeS === null || distanceM === null) return null;
    const avgW = finite(m.avgW, 0, 2000) ?? undefined;
    const wkg = finite(m.wkg, 0, 10) ?? undefined;
    return { t: 'finish', raceId, timeS, distanceM, avgW, wkg };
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
    return { self: rider, reply: { t: 'welcome', you: rider.id, routeId: msg.routeId, riders: others, now }, broadcast: { t: 'join', rider } };
  }
  if (!self) return { self, reply: { t: 'error', code: 'bad', message: 'dites bonjour d’abord' } };
  if (msg.t === 'race' || msg.t === 'finish') return { self };
  const next = { ...self, d: msg.d, v: msg.v, p: msg.p, at: now };
  return { self: next, broadcast: { t: 's', id: self.id, d: msg.d, v: msg.v, p: msg.p, at: now } };
}

/** Durée pendant laquelle une course reste ouverte aux arrivées (après son départ). */
export const RACE_OPEN_MS = 3 * 3600_000;

/** Annonce d'une course de groupe : départ dans 10 s à 15 min, une seule course à venir à la fois. */
export function announceRace(
  msg: Extract<Incoming, { t: 'race' }>,
  self: Rider,
  current: RaceInfo | undefined,
  now: number,
): { race?: RaceInfo; error?: Outgoing } {
  const lead = msg.startAt - now;
  if (lead < 10_000 || lead > 15 * 60_000) return { error: { t: 'error', code: 'race', message: 'le départ doit être dans 10 s à 15 min' } };
  if (current && current.startAt > now) return { error: { t: 'error', code: 'race', message: 'une course est déjà prévue' } };
  return { race: { id: `race-${msg.startAt}-${self.id.slice(0, 6)}`, name: msg.name, routeId: self.routeId, laps: msg.laps, startAt: msg.startAt, by: self.name } };
}

/** Course programmée d'une route ouverte (toutes les 30 min) : identifiant « sched-<départ> ». */
export function scheduledStart(raceId: string): number | null {
  const m = raceId.match(/^sched-(\d{10,14})$/);
  return m ? Number(m[1]) : null;
}

/**
 * Arrivée d'un cycliste : vérifie que la course existe et que le temps est possible,
 * puis classe. Renvoie la nouvelle liste (ou une erreur).
 */
export function recordFinish(
  msg: Extract<Incoming, { t: 'finish' }>,
  self: Rider,
  race: RaceInfo | undefined,
  results: ServerResult[],
  now: number,
  /** Tests uniquement (Worker local lancé avec --var DEV_RELAX_RACE_CHECKS:1) : pas de contrôle de vitesse. */
  relaxed = false,
): { results?: ServerResult[]; error?: Outgoing } {
  const start = race?.id === msg.raceId ? race.startAt : scheduledStart(msg.raceId);
  const bad = (message: string) => ({ error: { t: 'error', code: 'race', message } as Outgoing });
  if (start === null || start === undefined) return bad('course inconnue');
  if (race?.id === msg.raceId && race.laps === 0) return bad('une sortie de groupe n’a pas d’arrivée');
  if (now < start || now - start > RACE_OPEN_MS) return bad('course fermée');
  // 90 km/h de moyenne au plus, et pas plus vite que le temps écoulé depuis le départ.
  if (!relaxed && msg.distanceM / msg.timeS > 25) return bad('temps impossible');
  if (msg.timeS > (now - start) / 1000 + 30) return bad('temps impossible');
  if (results.some((r) => r.id === self.id)) return { results };
  const next = [...results, { id: self.id, name: self.name, color: self.color, timeS: Math.round(msg.timeS * 10) / 10, avgW: msg.avgW, wkg: msg.wkg }]
    .sort((a, b) => a.timeS - b.timeS)
    .slice(0, 200);
  return { results: next };
}
