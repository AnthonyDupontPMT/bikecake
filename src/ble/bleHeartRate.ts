import { BleSensor } from './bleSensor';
import { parseHeartRate } from './profiles';
import { CHAR, SERVICE } from './uuids';

/** Ceinture ou bracelet cardio (profil Heart Rate standard). */
export class BleHeartRate extends BleSensor {
  static async request(bluetooth: Bluetooth = navigator.bluetooth): Promise<BleHeartRate> {
    const device = await bluetooth.requestDevice({
      filters: [{ services: [SERVICE.heartRate] }],
      optionalServices: [SERVICE.deviceInformation, SERVICE.battery],
    });
    return new BleHeartRate(device, 'cardio');
  }

  protected async setup(server: BluetoothRemoteGATTServer): Promise<void> {
    const hr = await server.getPrimaryService(SERVICE.heartRate);
    await this.subscribe(hr, CHAR.heartRateMeasurement, (v) => {
      const bpm = parseHeartRate(v);
      if (bpm > 0) this.emit('metrics', { heartRateBpm: bpm });
    });
  }
}
