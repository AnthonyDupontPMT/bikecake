// Modèle puissance → vitesse sur route (base du moteur de ride de la phase 2).

export interface RiderParams {
  massKg: number; // cycliste + vélo
  crr: number;
  cda: number; // m²
  rho: number; // densité de l'air, kg/m³
}

export const DEFAULT_RIDER: RiderParams = { massKg: 83, crr: 0.004, cda: 0.32, rho: 1.225 };

const G = 9.81;

/** Puissance nécessaire (W) pour rouler à `v` m/s sur une pente `gradePct`. */
export function powerForSpeed(v: number, gradePct: number, p: RiderParams = DEFAULT_RIDER): number {
  const theta = Math.atan(gradePct / 100);
  const gravity = p.massKg * G * Math.sin(theta);
  const rolling = p.massKg * G * Math.cos(theta) * p.crr;
  const aero = 0.5 * p.rho * p.cda * v * v;
  return (gravity + rolling + aero) * v;
}

/** Vitesse d'équilibre (m/s) pour une puissance donnée, par dichotomie. */
export function speedForPower(watts: number, gradePct: number, p: RiderParams = DEFAULT_RIDER): number {
  if (watts <= 0 && gradePct >= 0) return 0;
  let lo = 0;
  let hi = 30; // 108 km/h
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (powerForSpeed(mid, gradePct, p) < watts) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Avance la vitesse d'un pas de temps (avec l'inertie) : le vélo accélère ou ralentit
 * progressivement, comme sur la route, au lieu de sauter à la vitesse d'équilibre.
 */
export function stepSpeed(v: number, watts: number, gradePct: number, dt: number, p: RiderParams = DEFAULT_RIDER): number {
  const theta = Math.atan(gradePct / 100);
  const resist = p.massKg * G * Math.sin(theta) + p.massKg * G * Math.cos(theta) * p.crr + 0.5 * p.rho * p.cda * v * v;
  // Force motrice : P / v, bornée à basse vitesse pour éviter l'infini au départ.
  const drive = Math.max(0, watts) / Math.max(v, 1);
  // Masse effective : + 1 kg pour l'inertie des roues.
  const a = (drive - resist) / (p.massKg + 1);
  let next = v + a * dt;
  // À l'arrêt, sans pédaler et sans pente descendante, on reste arrêté.
  if (next < 0) next = 0;
  return Math.min(next, 30);
}
