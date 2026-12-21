import { describe, expect, it } from 'vitest';
import { MSG, RIDE_MASK, RIDE_ON, ShiftDetector, ZWIFT_ASYNC, ZWIFT_SERVICE, ZWIFT_SYNC_RX, ZWIFT_SYNC_TX, ZwiftClick, parseClick, readVarintFields } from './zwiftClick';

/** Encodeur varint protobuf (pour fabriquer des trames de test). */
const varint = (n: number) => {
  const out: number[] = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 0x80;
    out.push(b);
  } while (n > 0);
  return out;
};
const field = (f: number, v: number) => [f * 8, ...varint(v)];
const v1 = (plus: boolean, minus: boolean) => Uint8Array.from([MSG.click, ...(plus ? [] : field(1, 1)), ...(minus ? [] : field(2, 1))]);
const v2 = (pressed: number) => Uint8Array.from([MSG.ride, ...field(1, (0xffffffff ^ pressed) >>> 0), 0x1a, 0x04, 0x08, 0x00, 0x10, 0x00]);

describe('Zwift Click : décodage', () => {
  it('lit les varints protobuf', () => {
    expect([...readVarintFields(Uint8Array.from([...field(1, 300), ...field(2, 1)]))]).toEqual([[1, 300], [2, 1]]);
  });
  it('v1 : 0 = appuyé, champ absent = appuyé', () => {
    expect(parseClick(v1(false, false))).toEqual({ kind: 'buttons', buttons: { plus: false, minus: false } });
    expect(parseClick(v1(true, false))).toEqual({ kind: 'buttons', buttons: { plus: true, minus: false } });
    expect(parseClick(Uint8Array.from([MSG.click, 0x08, 0x01, 0x10, 0x00]))).toEqual({ kind: 'buttons', buttons: { plus: false, minus: true } });
  });
  it('v2 : bit à 0 = appuyé (+ = 0x1000, − = 0x100), palettes analogiques ignorées', () => {
    expect(parseClick(v2(0))).toEqual({ kind: 'buttons', buttons: { plus: false, minus: false } });
    expect(parseClick(v2(RIDE_MASK.plus))).toEqual({ kind: 'buttons', buttons: { plus: true, minus: false } });
    expect(parseClick(v2(RIDE_MASK.minus))).toEqual({ kind: 'buttons', buttons: { plus: false, minus: true } });
    expect(parseClick(Uint8Array.from([MSG.ride]))).toEqual({ kind: 'other', type: MSG.ride });
    // flèches et boutons A / B / Y / Z (Click v2)
    expect(parseClick(v2(RIDE_MASK.up | RIDE_MASK.a))).toEqual({ kind: 'buttons', buttons: { plus: false, minus: false, nav: { up: true, a: true } } });
  });
  it('réponse à la poignée de main, batterie, messages vides', () => {
    expect(parseClick(Uint8Array.from([...RIDE_ON, 0x01, 0x03]))).toEqual({ kind: 'hello', version: 'v1' });
    expect(parseClick(Uint8Array.from([...RIDE_ON, 0x02, 0x03, 0xaa]))).toEqual({ kind: 'hello', version: 'v2' });
    expect(parseClick(Uint8Array.from([MSG.battery, 0x08, 87]))).toEqual({ kind: 'battery', pct: 87 });
    expect(parseClick(Uint8Array.from([MSG.empty]))).toEqual({ kind: 'other', type: MSG.empty });
  });
  it('un appui maintenu ne compte qu’une fois', () => {
    const d = new ShiftDetector();
    expect(d.push({ plus: true, minus: false })).toEqual([1]);
    expect(d.push({ plus: true, minus: false })).toEqual([]);
    expect(d.push({ plus: false, minus: false })).toEqual([]);
    expect(d.push({ plus: false, minus: true })).toEqual([-1]);
    expect(d.push({ plus: true, minus: true })).toEqual([1]);
    d.push({ plus: false, minus: false, nav: { left: true } });
    expect(d.navPressed).toEqual(['left']);
    d.push({ plus: false, minus: false, nav: { left: true, b: true } });
    expect(d.navPressed).toEqual(['b']);
  });
});

/** Faux Click en mémoire (GATT simulé). */
function fakeClick(version: 1 | 2, opts: { locked?: boolean } = {}) {
  const writes: number[][] = [];
  const chars = new Map<string, EventTarget & Record<string, unknown>>();
  const mk = (id: string) => {
    const c = new EventTarget() as EventTarget & Record<string, unknown>;
    c.startNotifications = async () => c;
    c.push = (bytes: Uint8Array) => {
      c.value = new DataView(bytes.buffer);
      c.dispatchEvent(new Event('characteristicvaluechanged'));
    };
    chars.set(id, c);
    return c;
  };
  const asyncChar = mk(ZWIFT_ASYNC);
  const tx = mk(ZWIFT_SYNC_TX);
  const rx = mk(ZWIFT_SYNC_RX);
  const pushTx = tx.push as unknown as (b: Uint8Array) => void;
  rx.writeValueWithoutResponse = async (b: Uint8Array) => {
    writes.push([...b]);
    setTimeout(() => pushTx(Uint8Array.from([...RIDE_ON, version, 0x03])), 5);
  };
  const service = { getCharacteristic: async (id: string) => chars.get(id) };
  const device = new EventTarget() as EventTarget & { name: string; gatt: unknown };
  device.name = version === 1 ? 'Zwift Click' : 'Zwift Click V2';
  const server = {
    connected: false,
    async connect() { server.connected = true; return server; },
    disconnect() { server.connected = false; device.dispatchEvent(new Event('gattserverdisconnected')); },
    async getPrimaryService(id: string) {
      if (opts.locked || (id === ZWIFT_SERVICE) !== (version === 1)) throw new Error('absent');
      return service;
    },
  };
  device.gatt = server;
  return { device: device as unknown as BluetoothDevice, writes, asyncChar: asyncChar as unknown as { push: (b: Uint8Array) => void } };
}

describe('Zwift Click : connexion', () => {
  for (const version of [1, 2] as const) {
    it(`v${version} : envoie « RideOn », puis + et − passent les vitesses`, async () => {
      const f = fakeClick(version);
      const click = new ZwiftClick(f.device, 'click');
      const shifts: number[] = [];
      click.onShift = (d) => shifts.push(d);
      await click.connect();
      expect(f.writes).toEqual([RIDE_ON]);
      await new Promise((r) => setTimeout(r, 20));
      expect(click.version).toBe(version === 1 ? 'v1' : 'v2');
      const frame = (plus: boolean, minus: boolean) =>
        version === 1 ? v1(plus, minus) : v2((plus ? RIDE_MASK.plus : 0) | (minus ? RIDE_MASK.minus : 0));
      f.asyncChar.push(frame(false, false));
      f.asyncChar.push(frame(true, false));
      f.asyncChar.push(frame(true, false)); // maintenu
      f.asyncChar.push(frame(false, false));
      f.asyncChar.push(frame(false, true));
      f.asyncChar.push(Uint8Array.from([MSG.battery, 0x08, 64]));
      expect(shifts).toEqual([1, -1]);
      expect(click.info.batteryPct).toBe(64);
      await click.disconnect();
    });
  }

  it('Click v2 verrouillé : message clair', async () => {
    const click = new ZwiftClick(fakeClick(2, { locked: true }).device, 'click');
    await expect(click.connect()).rejects.toThrow(/déverrouillé dans l’app Zwift/);
  });
});
