// Cyclistes virtuels : « les pâtissiers ». Chacun a sa puissance (W/kg), son poids et son style.

import { DEFAULT_RIDER, stepSpeed } from '../ble/physics';
import { gradeAt, routeLength, type Route } from '../ride/route';
import { draftFactor } from '../online/draft';
import { rng } from '../world/track';

export interface Bot {
  id: string;
  name: string;
  color: string;
  /** Puissance soutenue sur la course (W/kg). */
  wkg: number;
  massKg: number;
  /** Bonus en montée (grimpeur) ou sur le plat (rouleur). */
  climbBonus: number;
  d: number;
  v: number;
  /** Distance d'arrivée, et heure d'arrivée (ms) une fois arrivé. */
  finishedAt?: number;
  workJ: number;
  movingS: number;
}

const NAMES = ['Choux', 'Praline', 'Macaron', 'Éclair', 'Financier', 'Madeleine', 'Canelé', 'Paris-Brest', 'Tatin', 'Savarin', 'Dacquoise', 'Opéra'];
const COLORS = ['#ffb347', '#c792ea', '#6cb8ff', '#4fd1a5', '#ffe3b3', '#ff8a65'];

/** Peloton de cyclistes virtuels autour d'un niveau (W/kg), du plus faible au plus fort. */
export function makeBots(count: number, aroundWkg: number, seed = 1): Bot[] {
  const r = rng(seed);
  return Array.from({ length: count }, (_, i) => {
    const spread = count > 1 ? (i / (count - 1) - 0.5) * 0.9 : 0; // ±0,45 W/kg
    return {
      id: `bot-${i}`,
      name: NAMES[(i + seed) % NAMES.length],
      color: COLORS[i % COLORS.length],
      wkg: Math.max(1.5, Math.round((aroundWkg + spread + (r() - 0.5) * 0.15) * 100) / 100),
      massKg: Math.round(62 + r() * 22),
      climbBonus: (r() - 0.5) * 0.3,
      d: 0,
      v: 0,
      workJ: 0,
      movingS: 0,
    };
  });
}

/**
 * Avance les cyclistes virtuels de dt secondes. Ils roulent à leur puissance (un peu plus en montée
 * pour les grimpeurs), avec de petites variations, et profitent eux aussi de l'aspiration.
 */
export function stepBots(bots: Bot[], route: Route, dt: number, nowMs: number, finishM: number, others: { id: string; name: string; d: number }[], t: number): void {
  const L = routeLength(route);
  for (const b of bots) {
    if (b.finishedAt !== undefined) continue;
    const grade = gradeAt(route, b.d);
    const surge = 1 + 0.06 * Math.sin(t / 23 + b.massKg) + 0.03 * Math.sin(t / 7 + b.wkg * 10);
    const climb = grade > 2 ? 1 + b.climbBonus * Math.min(1, grade / 6) : 1 - b.climbBonus * 0.3;
    const pack = [...others, ...bots.filter((o) => o !== b && o.finishedAt === undefined)];
    const { factor, gapM } = draftFactor(b.d, pack, L);
    // Comme un vrai cycliste : relance (jusqu'à +15 %) pour ne pas perdre la roue de devant.
    const hold = gapM !== undefined && gapM > 2 ? 1 + Math.min(0.15, (gapM - 2) * 0.04) : 1;
    const watts = b.wkg * b.massKg * surge * climb * hold;
    const before = b.d;
    b.v = stepSpeed(b.v, watts, grade, dt, { ...DEFAULT_RIDER, massKg: b.massKg + 8, cda: DEFAULT_RIDER.cda * factor });
    b.d += b.v * dt;
    b.workJ += watts * dt;
    b.movingS += dt;
    if (b.d >= finishM) {
      // Heure d'arrivée interpolée sur le pas de temps.
      const f = (finishM - before) / (b.d - before || 1);
      b.finishedAt = nowMs - dt * 1000 * (1 - f);
      b.d = finishM;
    }
  }
}
