// Client de sortie en ligne : WebSocket vers /api/room/<salle>, reconnexion, positions des autres.

import { Emitter } from '../ble/emitter';

export interface RemoteRider {
  id: string;
  name: string;
  color: string;
  d: number;
  v: number;
  p: number;
  /** Heure locale de la dernière position reçue (ms). */
  at: number;
}

export type OnlineStatus = 'off' | 'connecting' | 'online' | 'reconnecting' | 'error';

export interface OnlineRace {
  id: string;
  name: string;
  routeId: string;
  laps: number;
  /** Départ, en heure LOCALE (corrigée de l'écart avec l'horloge du serveur). */
  startAt: number;
  by: string;
}

export interface OnlineResult {
  id: string;
  name: string;
  color: string;
  timeS: number;
  avgW?: number;
  wkg?: number;
}

interface Events {
  status: { status: OnlineStatus; message?: string };
  riders: RemoteRider[];
  race: OnlineRace | null;
  results: { raceId: string; results: OnlineResult[] };
  notice: string;
  /** Le salon roule sur une autre route (celle du premier arrivé). */
  wrongRoute: string;
}

export interface Profile {
  id: string;
  name: string;
  color: string;
}

const RETRY_MS = [1000, 2000, 4000, 8000, 15000];
/** Un cycliste muet depuis 15 s est retiré (connexion perdue sans « au revoir »). */
const SILENT_MS = 15_000;

export class OnlineClient extends Emitter<Events> {
  status: OnlineStatus = 'off';
  readonly riders = new Map<string, RemoteRider>();
  private ws?: WebSocket;
  private tries = 0;
  private closed = false;
  private timer?: ReturnType<typeof setTimeout>;
  private sweep?: ReturnType<typeof setInterval>;
  /** Heure serveur − heure locale (ms). */
  clockOffset = 0;
  race: OnlineRace | null = null;

  constructor(
    readonly room: string,
    readonly routeId: string,
    private readonly profile: Profile,
    private readonly makeSocket: (url: string) => WebSocket = (u) => new WebSocket(u),
    private readonly base = typeof location !== 'undefined' ? location : undefined,
  ) {
    super();
  }

  connect(): void {
    this.closed = false;
    this.open();
    this.sweep = setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [id, r] of this.riders) if (now - r.at > SILENT_MS) changed = this.riders.delete(id) || changed;
      if (changed) this.emitRiders();
    }, 3000);
  }

  disconnect(): void {
    this.closed = true;
    clearTimeout(this.timer);
    clearInterval(this.sweep);
    this.ws?.close(1000, 'au revoir');
    this.ws = undefined;
    this.riders.clear();
    this.emitRiders();
    this.setStatus('off');
  }

  /** Envoie sa position (à appeler ~2 fois par seconde). */
  sendState(d: number, v: number, p: number): void {
    if (this.status !== 'online' || this.ws?.readyState !== 1) return;
    this.ws.send(JSON.stringify({ t: 's', d: Math.round(d * 10) / 10, v: Math.round(v * 100) / 100, p: Math.round(p) }));
  }

  /** Annonce une course de groupe (départ en heure locale). */
  announceRace(laps: number, startAtLocal: number, name: string): void {
    this.sendRaw({ t: 'race', laps, startAt: Math.round(startAtLocal + this.clockOffset), name });
  }

  /** Envoie son arrivée. */
  sendFinish(raceId: string, timeS: number, distanceM: number, avgW?: number, wkg?: number): void {
    this.sendRaw({ t: 'finish', raceId, timeS, distanceM, avgW, wkg });
  }

  private sendRaw(m: unknown): void {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m));
  }

  private toLocalRace(r: Record<string, unknown>): OnlineRace {
    return { id: String(r.id), name: String(r.name), routeId: String(r.routeId), laps: Number(r.laps), startAt: Number(r.startAt) - this.clockOffset, by: String(r.by) };
  }

  private open(): void {
    const proto = this.base?.protocol === 'https:' ? 'wss' : 'ws';
    const url = `${proto}://${this.base?.host ?? 'localhost'}/api/room/${this.room}`;
    this.setStatus(this.tries ? 'reconnecting' : 'connecting');
    let ws: WebSocket;
    try {
      ws = this.makeSocket(url);
    } catch (err) {
      this.setStatus('error', err instanceof Error ? err.message : String(err));
      return;
    }
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', ...this.profile, routeId: this.routeId }));
    ws.onmessage = (e) => this.onMessage(String(e.data));
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.riders.clear();
      this.emitRiders();
      if (this.closed || this.status === 'error') return;
      const delay = RETRY_MS[Math.min(this.tries++, RETRY_MS.length - 1)];
      this.setStatus('reconnecting');
      this.timer = setTimeout(() => !this.closed && this.open(), delay);
    };
  }

  private onMessage(raw: string): void {
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    const now = Date.now();
    if (m.t === 'welcome') {
      this.tries = 0;
      if (typeof m.now === 'number') this.clockOffset = m.now - now;
      this.race = m.race ? this.toLocalRace(m.race as Record<string, unknown>) : null;
      this.emit('race', this.race);
      if (this.race && Array.isArray(m.results)) this.emit('results', { raceId: this.race.id, results: m.results as OnlineResult[] });
      this.riders.clear();
      for (const r of m.riders as RemoteRider[]) this.riders.set(r.id, { ...r, at: now });
      this.setStatus('online');
      this.emitRiders();
    } else if (m.t === 'join') {
      const r = m.rider as RemoteRider;
      this.riders.set(r.id, { ...r, at: now });
      this.emitRiders();
    } else if (m.t === 's') {
      const r = this.riders.get(String(m.id));
      if (r) {
        Object.assign(r, { d: m.d, v: m.v, p: m.p, at: now });
        this.emitRiders();
      }
    } else if (m.t === 'race') {
      this.race = this.toLocalRace(m.race as Record<string, unknown>);
      this.emit('race', this.race);
    } else if (m.t === 'results') {
      this.emit('results', { raceId: String(m.raceId), results: m.results as OnlineResult[] });
    } else if (m.t === 'leave') {
      if (this.riders.delete(String(m.id))) this.emitRiders();
    } else if (m.t === 'error' && m.code === 'race') {
      this.emit('notice', `Course : ${String(m.message ?? 'refus du serveur')}`);
    } else if (m.t === 'error') {
      const msg = m.code === 'route' ? `cette sortie roule sur une autre route (${m.routeId})` : m.code === 'full' ? 'sortie complète (50 cyclistes)' : String(m.message ?? 'refus du serveur');
      this.setStatus('error', msg);
      this.closed = true;
      if (m.code === 'route' && m.routeId) this.emit('wrongRoute', String(m.routeId));
    }
  }

  private emitRiders(): void {
    this.emit('riders', [...this.riders.values()]);
  }

  private setStatus(status: OnlineStatus, message?: string): void {
    this.status = status;
    this.emit('status', { status, message });
  }
}

/** Position estimée maintenant (la dernière reçue, avancée à sa vitesse). */
export const extrapolate = (r: RemoteRider, now: number) => r.d + r.v * Math.min(3, (now - r.at) / 1000);
