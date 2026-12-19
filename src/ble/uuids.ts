// UUID Bluetooth SIG utilisés par BikeCake.
// Écrits en forme longue (128 bits, texte) : certains navigateurs, dont Bluefy sur iPad,
// acceptent mal les UUID numériques courts.

/** 0x1826 -> « 00001826-0000-1000-8000-00805f9b34fb » */
export const uuid = (short: number): string => `0000${short.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`;

export const SERVICE = {
  fitnessMachine: uuid(0x1826), // FTMS : données + contrôle du home trainer
  cyclingPower: uuid(0x1818), // repli lecture seule (puissance/cadence)
  cyclingSpeedCadence: uuid(0x1816),
  heartRate: uuid(0x180d),
  deviceInformation: uuid(0x180a),
  battery: uuid(0x180f),
} as const;

export const CHAR = {
  // FTMS
  fitnessMachineFeature: uuid(0x2acc),
  indoorBikeData: uuid(0x2ad2),
  supportedResistanceLevelRange: uuid(0x2ad6),
  supportedPowerRange: uuid(0x2ad8),
  fitnessMachineControlPoint: uuid(0x2ad9),
  fitnessMachineStatus: uuid(0x2ada),
  // Cycling Power
  cyclingPowerMeasurement: uuid(0x2a63),
  // Heart Rate
  heartRateMeasurement: uuid(0x2a37),
  // Device Information
  manufacturerName: uuid(0x2a29),
  modelNumber: uuid(0x2a24),
  firmwareRevision: uuid(0x2a26),
  hardwareRevision: uuid(0x2a27),
  // Battery
  batteryLevel: uuid(0x2a19),
} as const;
