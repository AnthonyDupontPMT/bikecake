// Enregistrement d'une sortie : un échantillon par seconde, pause et reprise.

export interface RideSample {
  /** Horodatage (ms depuis 1970). */
  t: number;
  powerW?: number;
  cadenceRpm?: number;
  heartRateBpm?: number;
  speedMs: number;
  /** Distance depuis le début de la sortie (m). */
  distanceM: number;
  altitudeM?: number;
}

export interface Ride {
  id: string;
  name: string;
  startedAt: number;
  routeId?: string;
  samples: RideSample[];
  stravaActivityId?: number;
}

export type RecorderState = 'idle' | 'recording' | 'paused';

/** Écart au-delà duquel deux échantillons sont séparés par une pause (s). */
export const PAUSE_GAP_S = 5;

export class Recorder {
  state: RecorderState = 'idle';
  ride: Ride | null = null;
  private distanceOffset = 0;

  start(now: number, engineDistanceM: number, routeId?: string, name?: string): Ride {
    if (typeof name !== 'string' || !name.trim()) name = defaultName(now);
    this.ride = { id: `ride-${now}`, name, startedAt: now, routeId, samples: [] };
    this.distanceOffset = engineDistanceM;
    this.state = 'recording';
    return this.ride;
  }

  /** Reprend une sortie sauvegardée (après un plantage ou un rechargement). */
  restore(ride: Ride, engineDistanceM: number): void {
    this.ride = ride;
    const last = ride.samples[ride.samples.length - 1];
    this.distanceOffset = engineDistanceM - (last?.distanceM ?? 0);
    this.state = 'paused';
  }

  pause(): void {
    if (this.state === 'recording') this.state = 'paused';
  }

  resume(engineDistanceM: number): void {
    if (this.state !== 'paused' || !this.ride) return;
    const last = this.ride.samples[this.ride.samples.length - 1];
    // La distance parcourue pendant la pause ne compte pas.
    this.distanceOffset = engineDistanceM - (last?.distanceM ?? 0);
    this.state = 'recording';
  }

  /** Ajoute un échantillon si on enregistre et qu'une seconde s'est écoulée. */
  add(s: Omit<RideSample, 'distanceM'> & { engineDistanceM: number }): boolean {
    if (this.state !== 'recording' || !this.ride) return false;
    const last = this.ride.samples[this.ride.samples.length - 1];
    if (last && s.t - last.t < 1000) return false;
    const { engineDistanceM, ...rest } = s;
    this.ride.samples.push({ ...rest, distanceM: Math.max(0, engineDistanceM - this.distanceOffset) });
    return true;
  }

  stop(): Ride | null {
    const r = this.ride;
    this.ride = null;
    this.state = 'idle';
    return r;
  }
}

export interface RideSummary {
  elapsedS: number;
  movingS: number;
  distanceM: number;
  avgPowerW?: number;
  maxPowerW?: number;
  avgHr?: number;
  maxHr?: number;
  avgCadence?: number;
  workKj: number;
  avgSpeedMs: number;
  maxSpeedMs: number;
  climbM: number;
}

export function summarize(ride: Ride): RideSummary {
  const s = ride.samples;
  let movingS = 0;
  let workJ = 0;
  let climb = 0;
  for (let i = 1; i < s.length; i++) {
    const dt = (s[i].t - s[i - 1].t) / 1000;
    if (dt <= PAUSE_GAP_S) {
      movingS += dt;
      workJ += (s[i].powerW ?? 0) * dt;
    }
    const a0 = s[i - 1].altitudeM;
    const a1 = s[i].altitudeM;
    if (a0 !== undefined && a1 !== undefined && a1 > a0) climb += a1 - a0;
  }
  const vals = (k: 'powerW' | 'heartRateBpm' | 'cadenceRpm') => s.map((x) => x[k]).filter((v): v is number => v !== undefined);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);
  const max = (xs: number[]) => (xs.length ? Math.max(...xs) : undefined);
  const p = vals('powerW');
  const hr = vals('heartRateBpm');
  const cad = vals('cadenceRpm').filter((c) => c > 0);
  const distanceM = s.length ? s[s.length - 1].distanceM : 0;
  return {
    elapsedS: s.length ? (s[s.length - 1].t - s[0].t) / 1000 : 0,
    movingS,
    distanceM,
    avgPowerW: avg(p),
    maxPowerW: max(p),
    avgHr: avg(hr),
    maxHr: max(hr),
    avgCadence: avg(cad),
    workKj: workJ / 1000,
    avgSpeedMs: movingS > 0 ? distanceM / movingS : 0,
    maxSpeedMs: s.length ? Math.max(...s.map((x) => x.speedMs)) : 0,
    climbM: climb,
  };
}

export function defaultName(t: number): string {
  const h = new Date(t).getHours();
  const moment = h < 11 ? 'du matin' : h < 14 ? 'du midi' : h < 18 ? "de l'après-midi" : 'du soir';
  return `Sortie BikeCake ${moment}`;
}
