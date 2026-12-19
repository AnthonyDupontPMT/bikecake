// Décodeurs des profils secondaires : cardio (0x2A37) et Cycling Power (0x2A63).

/** « Heart Rate Measurement » : renvoie la fréquence cardiaque en bpm. */
export function parseHeartRate(view: DataView): number {
  const flags = view.getUint8(0);
  return flags & 0x01 ? view.getUint16(1, true) : view.getUint8(1);
}

export interface CyclingPowerSample {
  powerW: number;
  /** Révolutions de manivelle cumulées et horodatage (1/1024 s), si présents. */
  crank?: { revs: number; time: number };
  /** Révolutions de roue cumulées et horodatage (1/2048 s), si présents. */
  wheel?: { revs: number; time: number };
}

export function parseCyclingPower(view: DataView): CyclingPowerSample {
  const flags = view.getUint16(0, true);
  const out: CyclingPowerSample = { powerW: view.getInt16(2, true) };
  let o = 4;
  if (flags & (1 << 0)) o += 1; // équilibre gauche/droite
  if (flags & (1 << 2)) o += 2; // couple cumulé
  if (flags & (1 << 4)) {
    out.wheel = { revs: view.getUint32(o, true), time: view.getUint16(o + 4, true) };
    o += 6;
  }
  if (flags & (1 << 5)) {
    out.crank = { revs: view.getUint16(o, true), time: view.getUint16(o + 2, true) };
  }
  return out;
}

/**
 * Calcule la cadence (rpm) à partir de deux échantillons de manivelle successifs.
 * Gère le débordement des compteurs 16 bits. Renvoie null si rien n'a bougé.
 */
export function cadenceFromCrank(
  prev: { revs: number; time: number },
  next: { revs: number; time: number },
): number | null {
  const dRevs = (next.revs - prev.revs + 0x10000) % 0x10000;
  const dTime = (next.time - prev.time + 0x10000) % 0x10000;
  if (dTime === 0) return null;
  return (dRevs / (dTime / 1024)) * 60;
}

/** Vitesse (km/h) à partir de deux échantillons de roue, circonférence en mètres. */
export function speedFromWheel(
  prev: { revs: number; time: number },
  next: { revs: number; time: number },
  circumferenceM = 2.105,
): number | null {
  const dRevs = (next.revs - prev.revs + 0x100000000) % 0x100000000;
  const dTime = (next.time - prev.time + 0x10000) % 0x10000;
  if (dTime === 0) return null;
  return ((dRevs * circumferenceM) / (dTime / 2048)) * 3.6;
}
