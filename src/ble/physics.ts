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
