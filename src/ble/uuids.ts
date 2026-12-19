// UUID Bluetooth SIG (forme courte 16 bits) utilisés par Roulevent.

export const SERVICE = {
  fitnessMachine: 0x1826, // FTMS : données + contrôle du home trainer
  cyclingPower: 0x1818, // repli lecture seule (puissance/cadence)
  cyclingSpeedCadence: 0x1816,
  heartRate: 0x180d,
  deviceInformation: 0x180a,
  battery: 0x180f,
} as const;

export const CHAR = {
  // FTMS
  fitnessMachineFeature: 0x2acc,
  indoorBikeData: 0x2ad2,
  supportedResistanceLevelRange: 0x2ad6,
  supportedPowerRange: 0x2ad8,
  fitnessMachineControlPoint: 0x2ad9,
  fitnessMachineStatus: 0x2ada,
  // Cycling Power
  cyclingPowerMeasurement: 0x2a63,
  // Heart Rate
  heartRateMeasurement: 0x2a37,
  // Device Information
  manufacturerName: 0x2a29,
  modelNumber: 0x2a24,
  firmwareRevision: 0x2a26,
  hardwareRevision: 0x2a27,
  // Battery
  batteryLevel: 0x2a19,
} as const;
