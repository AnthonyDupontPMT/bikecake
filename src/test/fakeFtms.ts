// Faux trainer FTMS en mémoire, qui imite l'API Web Bluetooth pour les tests.

type Handler = (bytes: Uint8Array) => void;

/** « 00001826-0000-… » ou 0x1826 -> 0x1826 */
const short = (u: number | string) => (typeof u === 'string' ? parseInt(u.slice(4, 8), 16) : u);

export class FakeCharacteristic extends EventTarget {
  value?: DataView;
  notifying = false;
  writes: number[][] = [];
  constructor(
    readonly uuid: number,
    private readonly readBytes?: number[],
    private readonly onWrite?: Handler,
  ) {
    super();
  }
  async readValue() {
    if (!this.readBytes) throw new Error('not readable');
    return new DataView(Uint8Array.from(this.readBytes).buffer);
  }
  async startNotifications() {
    this.notifying = true;
    return this;
  }
  async writeValueWithResponse(bytes: BufferSource) {
    const arr = Array.from(new Uint8Array(bytes as ArrayBuffer));
    this.writes.push(arr);
    this.onWrite?.(Uint8Array.from(arr));
  }
  push(bytes: number[]) {
    if (!this.notifying) return;
    this.value = new DataView(Uint8Array.from(bytes).buffer);
    this.dispatchEvent(new Event('characteristicvaluechanged'));
  }
}

export interface FakeOptions {
  /** Codes de résultat à renvoyer, par opcode (défaut : succès). */
  results?: Record<number, number>;
  /** N'envoie aucun accusé (certains trainers). */
  silent?: boolean;
  withFtms?: boolean;
}

export function createFakeTrainer(opts: FakeOptions = {}) {
  const results = { ...opts.results };
  const cp: FakeCharacteristic = new FakeCharacteristic(0x2ad9, undefined, (b) => {
    if (opts.silent) return;
    const code = results[b[0]] ?? 0x01;
    setTimeout(() => cp.push([0x80, b[0], code]), 5);
  });
  const bikeData = new FakeCharacteristic(0x2ad2);
  const ftmsChars = new Map<number, FakeCharacteristic>([
    // ERG + pente + résistance
    [0x2acc, new FakeCharacteristic(0x2acc, [0x02, 0x40, 0x00, 0x00, 0x0c, 0x20, 0x00, 0x00])],
    [0x2ad8, new FakeCharacteristic(0x2ad8, [0x00, 0x00, 0xe8, 0x03, 0x01, 0x00])],
    [0x2ad2, bikeData],
    [0x2ad9, cp],
    [0x2ada, new FakeCharacteristic(0x2ada)],
  ]);
  const disChars = new Map<number, FakeCharacteristic>([
    [0x2a29, new FakeCharacteristic(0x2a29, [...new TextEncoder().encode('Decathlon')])],
    [0x2a24, new FakeCharacteristic(0x2a24, [...new TextEncoder().encode('D100')])],
  ]);
  const service = (chars: Map<number, FakeCharacteristic>) => ({
    async getCharacteristic(uuid: number | string) {
      const c = chars.get(short(uuid));
      if (!c) throw new Error(`no characteristic ${uuid.toString(16)}`);
      return c;
    },
  });
  const services = new Map<number, ReturnType<typeof service>>();
  if (opts.withFtms !== false) services.set(0x1826, service(ftmsChars));
  services.set(0x180a, service(disChars));

  const device = new EventTarget() as EventTarget & { name: string; gatt: unknown };
  device.name = 'Van Rysel D100';
  const server = {
    connected: false,
    device,
    async connect() {
      server.connected = true;
      return server;
    },
    disconnect() {
      if (!server.connected) return;
      server.connected = false;
      device.dispatchEvent(new Event('gattserverdisconnected'));
    },
    async getPrimaryService(uuid: number | string) {
      const s = services.get(short(uuid));
      if (!s) throw new Error(`no service ${uuid.toString(16)}`);
      return s;
    },
  };
  device.gatt = server;
  return { device: device as unknown as BluetoothDevice, server, cp, bikeData, results };
}
