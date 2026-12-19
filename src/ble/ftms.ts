// Décodage / encodage du profil Fitness Machine Service (FTMS v1.0).
// Fonctions pures, sans dépendance au Bluetooth : testées dans ftms.test.ts.

export interface IndoorBikeData {
  speedKmh?: number;
  avgSpeedKmh?: number;
  cadenceRpm?: number;
  avgCadenceRpm?: number;
  distanceM?: number;
  resistanceLevel?: number;
  powerW?: number;
  avgPowerW?: number;
  energyKcal?: number;
  heartRateBpm?: number;
  elapsedS?: number;
  remainingS?: number;
}

/** Décode une notification « Indoor Bike Data » (0x2AD2). */
export function parseIndoorBikeData(view: DataView): IndoorBikeData {
  const flags = view.getUint16(0, true);
  let o = 2;
  const out: IndoorBikeData = {};
  const has = (bit: number) => (flags & (1 << bit)) !== 0;

  // Bit 0 « More Data » est inversé : 0 => la vitesse instantanée est présente.
  if (!has(0)) { out.speedKmh = view.getUint16(o, true) / 100; o += 2; }
  if (has(1)) { out.avgSpeedKmh = view.getUint16(o, true) / 100; o += 2; }
  if (has(2)) { out.cadenceRpm = view.getUint16(o, true) / 2; o += 2; }
  if (has(3)) { out.avgCadenceRpm = view.getUint16(o, true) / 2; o += 2; }
  if (has(4)) {
    out.distanceM = view.getUint16(o, true) | (view.getUint8(o + 2) << 16);
    o += 3;
  }
  if (has(5)) { out.resistanceLevel = view.getInt16(o, true); o += 2; }
  if (has(6)) { out.powerW = view.getInt16(o, true); o += 2; }
  if (has(7)) { out.avgPowerW = view.getInt16(o, true); o += 2; }
  if (has(8)) {
    const total = view.getUint16(o, true);
    if (total !== 0xffff) out.energyKcal = total;
    o += 5; // total (u16) + par heure (u16) + par minute (u8)
  }
  if (has(9)) { out.heartRateBpm = view.getUint8(o); o += 1; }
  if (has(10)) { o += 1; } // équivalent métabolique, ignoré
  if (has(11)) { out.elapsedS = view.getUint16(o, true); o += 2; }
  if (has(12)) { out.remainingS = view.getUint16(o, true); o += 2; }
  return out;
}

export interface FtmsFeatures {
  machine: {
    cadence: boolean;
    totalDistance: boolean;
    resistanceLevel: boolean;
    heartRate: boolean;
    powerMeasurement: boolean;
    elapsedTime: boolean;
  };
  target: {
    resistance: boolean;
    power: boolean;
    indoorBikeSimulation: boolean;
    wheelCircumference: boolean;
    spinDown: boolean;
    cadence: boolean;
  };
  rawMachine: number;
  rawTarget: number;
}

/** Décode la caractéristique « Fitness Machine Feature » (0x2ACC). */
export function parseFeatures(view: DataView): FtmsFeatures {
  const m = view.getUint32(0, true);
  const t = view.byteLength >= 8 ? view.getUint32(4, true) : 0;
  const bit = (v: number, b: number) => (v & (1 << b)) !== 0;
  return {
    machine: {
      cadence: bit(m, 1),
      totalDistance: bit(m, 2),
      resistanceLevel: bit(m, 7),
      heartRate: bit(m, 10),
      powerMeasurement: bit(m, 14),
      elapsedTime: bit(m, 12),
    },
    target: {
      resistance: bit(t, 2),
      power: bit(t, 3),
      indoorBikeSimulation: bit(t, 13),
      wheelCircumference: bit(t, 14),
      spinDown: bit(t, 15),
      cadence: bit(t, 16),
    },
    rawMachine: m,
    rawTarget: t,
  };
}

export interface Range { min: number; max: number; step: number }

/** « Supported Power Range » (0x2AD8) : sint16 min, sint16 max, uint16 pas, en watts. */
export function parsePowerRange(view: DataView): Range {
  return { min: view.getInt16(0, true), max: view.getInt16(2, true), step: view.getUint16(4, true) };
}

/** « Supported Resistance Level Range » (0x2AD6) : résolution 0,1. */
export function parseResistanceRange(view: DataView): Range {
  return {
    min: view.getInt16(0, true) / 10,
    max: view.getInt16(2, true) / 10,
    step: view.getUint16(4, true) / 10,
  };
}

// ---------- Point de contrôle (0x2AD9) ----------

export const OP = {
  requestControl: 0x00,
  reset: 0x01,
  setTargetResistance: 0x04,
  setTargetPower: 0x05,
  startOrResume: 0x07,
  stopOrPause: 0x08,
  setIndoorBikeSimulation: 0x11,
  responseCode: 0x80,
} as const;

export const OP_NAMES: Record<number, string> = {
  0x00: 'Demande de contrôle',
  0x01: 'Réinitialisation',
  0x04: 'Résistance cible',
  0x05: 'Puissance cible (ERG)',
  0x07: 'Démarrage',
  0x08: 'Arrêt/pause',
  0x11: 'Simulation (pente)',
};

export const RESULT = {
  success: 0x01,
  notSupported: 0x02,
  invalidParameter: 0x03,
  failed: 0x04,
  controlNotPermitted: 0x05,
} as const;

export const RESULT_NAMES: Record<number, string> = {
  0x01: 'succès',
  0x02: 'non pris en charge',
  0x03: 'paramètre invalide',
  0x04: 'échec',
  0x05: 'contrôle non accordé',
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const encodeRequestControl = (): Uint8Array<ArrayBuffer> => Uint8Array.of(OP.requestControl);
export const encodeReset = (): Uint8Array<ArrayBuffer> => Uint8Array.of(OP.reset);
export const encodeStart = (): Uint8Array<ArrayBuffer> => Uint8Array.of(OP.startOrResume);

export function encodeTargetPower(watts: number): Uint8Array<ArrayBuffer> {
  const buf = new DataView(new ArrayBuffer(3));
  buf.setUint8(0, OP.setTargetPower);
  buf.setInt16(1, clamp(Math.round(watts), -32768, 32767), true);
  return new Uint8Array(buf.buffer);
}

/** Niveau de résistance, résolution 0,1 (uint8 selon FTMS v1.0). */
export function encodeTargetResistance(level: number): Uint8Array<ArrayBuffer> {
  return Uint8Array.of(OP.setTargetResistance, clamp(Math.round(level * 10), 0, 255));
}

export interface SimulationParams {
  /** Pente en % (ex. 5 pour 5 %). */
  gradePct: number;
  /** Vent de face en m/s (négatif = vent dans le dos). */
  windMps?: number;
  /** Coefficient de résistance au roulement. */
  crr?: number;
  /** Coefficient de traînée aérodynamique « Cw » en kg/m (≈ 0,5·ρ·CdA). */
  cw?: number;
}

export function encodeSimulation(p: SimulationParams): Uint8Array<ArrayBuffer> {
  const buf = new DataView(new ArrayBuffer(7));
  buf.setUint8(0, OP.setIndoorBikeSimulation);
  buf.setInt16(1, clamp(Math.round((p.windMps ?? 0) * 1000), -32768, 32767), true);
  buf.setInt16(3, clamp(Math.round(p.gradePct * 100), -32768, 32767), true);
  buf.setUint8(5, clamp(Math.round((p.crr ?? 0.004) * 10000), 0, 255));
  buf.setUint8(6, clamp(Math.round((p.cw ?? 0.51) * 100), 0, 255));
  return new Uint8Array(buf.buffer);
}

export interface ControlPointResponse { requestOp: number; result: number }

export function parseControlPointResponse(view: DataView): ControlPointResponse | null {
  if (view.byteLength < 3 || view.getUint8(0) !== OP.responseCode) return null;
  return { requestOp: view.getUint8(1), result: view.getUint8(2) };
}

// ---------- Statut (0x2ADA) ----------

const STATUS_NAMES: Record<number, string> = {
  0x01: 'réinitialisé',
  0x02: 'arrêté ou mis en pause',
  0x03: 'arrêté par sécurité',
  0x04: 'démarré',
  0x07: 'résistance cible modifiée',
  0x08: 'puissance cible modifiée',
  0x12: 'paramètres de simulation modifiés',
  0x13: 'circonférence de roue modifiée',
  0x14: 'statut de calibration (spin down)',
  0xff: 'contrôle perdu',
};

export function describeStatus(view: DataView): string {
  const op = view.getUint8(0);
  return STATUS_NAMES[op] ?? `statut 0x${op.toString(16).padStart(2, '0')}`;
}

export function toHex(view: DataView): string {
  const parts: string[] = [];
  for (let i = 0; i < view.byteLength; i++) parts.push(view.getUint8(i).toString(16).padStart(2, '0'));
  return parts.join(' ');
}
