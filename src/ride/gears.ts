// Vitesses virtuelles : chaque vitesse ajoute un écart de pente au trainer (mode simulation).
// Vitesse 12 = neutre (pente réelle), plus haut = plus dur, plus bas = plus facile.

export const GEAR_COUNT = 24;
export const NEUTRAL_GEAR = 12;
/** Écart de pente ressentie par vitesse, en points de %. */
export const GRADE_PER_GEAR = 1;
export const GRADE_MIN = -10;
export const GRADE_MAX = 20;

export const clampGear = (g: number) => Math.min(GEAR_COUNT, Math.max(1, Math.round(g)));

/** Pente envoyée au trainer pour une pente de route et une vitesse virtuelle. */
export function effectiveGrade(roadGradePct: number, gear: number): number {
  const g = roadGradePct + (clampGear(gear) - NEUTRAL_GEAR) * GRADE_PER_GEAR;
  return Math.round(Math.min(GRADE_MAX, Math.max(GRADE_MIN, g)) * 10) / 10;
}

/**
 * Touches qui passent les vitesses. BikeControl (mode « clavier Bluetooth ») peut envoyer
 * ces touches depuis un Zwift Click ; un clavier ordinaire marche aussi.
 */
export const SHIFT_UP_KEYS = ['+', '=', 'PageUp', 'ArrowRight', 'k'];
export const SHIFT_DOWN_KEYS = ['-', '_', 'PageDown', 'ArrowLeft', 'j'];

export function shiftFromKey(key: string): 1 | -1 | 0 {
  if (SHIFT_UP_KEYS.includes(key)) return 1;
  if (SHIFT_DOWN_KEYS.includes(key)) return -1;
  return 0;
}
