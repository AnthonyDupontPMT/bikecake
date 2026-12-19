// Aspiration : rouler dans la roue d'un autre cycliste réduit la résistance de l'air.

export interface OtherRider {
  id: string;
  name: string;
  d: number;
}

/** Réduction maximale de la traînée, juste derrière (≈ 30 % comme en peloton). */
export const MAX_DRAFT = 0.3;
const NEAR_M = 1;
const FAR_M = 12;

/** Écart (m) de b devant a sur une boucle de longueur L, dans ]−L/2, L/2]. */
export function gapAhead(a: number, b: number, L: number): number {
  let g = (((b - a) % L) + L) % L;
  if (g > L / 2) g -= L;
  return g;
}

/** Facteur à appliquer au CdA (1 = pas d'aspiration) et le cycliste dans la roue duquel on est. */
export function draftFactor(myD: number, others: OtherRider[], L: number): { factor: number; leader?: OtherRider; gapM?: number } {
  let best: { o: OtherRider; g: number } | null = null;
  for (const o of others) {
    const g = gapAhead(myD, o.d, L);
    if (g > 0.3 && g <= FAR_M && (!best || g < best.g)) best = { o, g };
  }
  if (!best) return { factor: 1 };
  const t = Math.min(1, Math.max(0, (best.g - NEAR_M) / (FAR_M - NEAR_M)));
  return { factor: 1 - MAX_DRAFT * (1 - t), leader: best.o, gapM: best.g };
}
