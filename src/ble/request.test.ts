import { describe, expect, it } from 'vitest';
import { BleTrainer } from './bleTrainer';
import { errMsg } from './bleSensor';
import { createFakeTrainer } from '../test/fakeFtms';

function fakeBluetooth(behaviours: Array<'ok' | 'two' | 'cancel'>) {
  type Opts = { filters?: BluetoothLEScanFilter[]; optionalServices?: BluetoothServiceUUID[] };
  const calls: Opts[] = [];
  const { device } = createFakeTrainer();
  const bt = {
    async requestDevice(opts: Opts) {
      calls.push(opts);
      const b = behaviours[calls.length - 1];
      if (b === 'two') throw 2; // ce que Bluefy a renvoyé
      if (b === 'cancel') throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError');
      return device;
    },
  } as unknown as Bluetooth;
  return { bt, calls };
}

describe('Recherche du trainer', () => {
  it('utilise des UUID longs (128 bits) dans les filtres', async () => {
    const { bt, calls } = fakeBluetooth(['ok']);
    await BleTrainer.request({ bluetooth: bt });
    const services = calls[0].filters!.flatMap((f) => f.services ?? []);
    expect(services).toContain('00001826-0000-1000-8000-00805f9b34fb');
    expect(calls[0].optionalServices!.every((u) => typeof u === 'string' && u.length === 36)).toBe(true);
  });

  it('retente avec des filtres simplifiés si le navigateur refuse les premiers', async () => {
    const { bt, calls } = fakeBluetooth(['two', 'ok']);
    const retried: unknown[] = [];
    const t = await BleTrainer.request({ bluetooth: bt, onRetry: (e) => retried.push(e) });
    expect(t).toBeInstanceOf(BleTrainer);
    expect(retried).toEqual([2]);
    expect(calls[1].filters!.every((f) => f.services && !f.namePrefix)).toBe(true);
  });

  it('ne retente pas si l’utilisateur annule', async () => {
    const { bt, calls } = fakeBluetooth(['cancel', 'ok']);
    await expect(BleTrainer.request({ bluetooth: bt })).rejects.toThrow(/cancelled/);
    expect(calls).toHaveLength(1);
  });

  it('sur iOS (Bluefy), n’utilise aucun filtre par nom', async () => {
    const { bt, calls } = fakeBluetooth(['ok']);
    await BleTrainer.request({ bluetooth: bt, ios: true });
    expect(calls[0].filters!.some((f) => f.namePrefix)).toBe(false);
    expect(calls[0].filters).toHaveLength(2);
  });

  it('ailleurs, ajoute les filtres par nom Van Rysel', async () => {
    const { bt, calls } = fakeBluetooth(['ok']);
    await BleTrainer.request({ bluetooth: bt, ios: false });
    expect(calls[0].filters!.some((f) => f.namePrefix === 'Van Rysel')).toBe(true);
  });

  it('explique quand Web Bluetooth est absent', async () => {
    await expect(BleTrainer.request({ bluetooth: {} as Bluetooth })).rejects.toThrow(/Bluefy/);
  });

  it('décrit une erreur non standard', () => {
    expect(errMsg(2)).toBe('erreur non standard « 2 » (number)');
    expect(errMsg(new DOMException('nope', 'SecurityError'))).toBe('SecurityError : nope');
    expect(errMsg({})).toBe('erreur vide renvoyée par le navigateur');
    expect(errMsg({ message: 'GATT operation already in progress' })).toBe('GATT operation already in progress');
  });
});
