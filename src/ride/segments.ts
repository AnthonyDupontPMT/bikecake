// Segments chronométrés et records personnels.

import { routeLength, type Route, type Segment } from './route';

export interface SegmentLive {
  segment: Segment;
  elapsedS: number;
  remainingM: number;
  pbS?: number;
}

export interface SegmentResult {
  segment: Segment;
  routeId: string;
  timeS: number;
  previousPbS?: number;
  isPb: boolean;
}

const PB_KEY = 'bikecake.pbs.v1';
type Pbs = Record<string, { timeS: number; at: number }>;

export function loadPbs(): Pbs {
  try {
    const v = JSON.parse(localStorage.getItem(PB_KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function savePbs(p: Pbs): void {
  try {
    localStorage.setItem(PB_KEY, JSON.stringify(p));
  } catch {
    /* indisponible */
  }
}

/** Saut de distance au-delà duquel on considère une téléportation (reprise, changement de route). */
const MAX_JUMP_M = 150;

export class SegmentTracker {
  private prevD?: number;
  private prevT?: number;
  private current?: { seg: Segment; startT: number; startD: number };
  private readonly L: number;

  constructor(readonly route: Route, private pbs: Pbs = loadPbs(), private persist = true) {
    this.L = routeLength(route);
  }

  /** À appeler à chaque mise à jour de la distance. `active` = sortie en cours d'enregistrement. */
  update(distanceM: number, t: number, active: boolean): SegmentResult | null {
    const prevD = this.prevD;
    const prevT = this.prevT;
    this.prevD = distanceM;
    this.prevT = t;
    if (!active || prevD === undefined || prevT === undefined || distanceM - prevD > MAX_JUMP_M || distanceM < prevD) {
      this.current = undefined;
      return null;
    }
    if (distanceM === prevD) return null;
    const timeAt = (d: number) => prevT + ((t - prevT) * (d - prevD)) / (distanceM - prevD);

    if (this.current) {
      const endD = this.current.startD + (this.current.seg.endM - this.current.seg.startM);
      if (distanceM >= endD) {
        const seg = this.current.seg;
        const timeS = (timeAt(endD) - this.current.startT) / 1000;
        this.current = undefined;
        return this.finish(seg, timeS);
      }
      return null;
    }
    for (const seg of this.route.segments ?? []) {
      const lap = Math.floor(distanceM / this.L);
      for (const k of [lap - 1, lap]) {
        const startAbs = k * this.L + seg.startM;
        if (prevD < startAbs && distanceM >= startAbs) {
          this.current = { seg, startT: timeAt(startAbs), startD: startAbs };
          return null;
        }
      }
    }
    return null;
  }

  live(now: number): SegmentLive | null {
    const c = this.current;
    if (!c || this.prevD === undefined) return null;
    return {
      segment: c.seg,
      elapsedS: (now - c.startT) / 1000,
      remainingM: Math.max(0, c.startD + (c.seg.endM - c.seg.startM) - this.prevD),
      pbS: this.pbs[this.key(c.seg)]?.timeS,
    };
  }

  pbFor(seg: Segment): number | undefined {
    return this.pbs[this.key(seg)]?.timeS;
  }

  private key(seg: Segment) {
    return `${this.route.id}:${seg.id}`;
  }

  private finish(seg: Segment, timeS: number): SegmentResult {
    const k = this.key(seg);
    const prev = this.pbs[k]?.timeS;
    const isPb = prev === undefined || timeS < prev;
    if (isPb) {
      this.pbs = { ...this.pbs, [k]: { timeS, at: Date.now() } };
      if (this.persist) savePbs({ ...loadPbs(), [k]: this.pbs[k] });
    }
    return { segment: seg, routeId: this.route.id, timeS, previousPbS: prev, isPb };
  }
}
