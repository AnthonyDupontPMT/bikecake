import { Emitter } from './emitter';
import { CHAR, SERVICE } from './uuids';
import type { ConnState, DeviceInfo, LogLevel, SensorEvents } from './types';

const RECONNECT_DELAYS_MS = [1000, 2000, 3000, 5000, 8000, 10000, 10000, 10000];

/**
 * Base commune aux capteurs Bluetooth : connexion GATT, lecture des infos
 * appareil et reconnexion automatique si le lien tombe en pleine sortie.
 */
export abstract class BleSensor extends Emitter<SensorEvents> {
  state: ConnState = 'disconnected';
  info: DeviceInfo;
  protected server?: BluetoothRemoteGATTServer;
  private userClosed = false;
  private reconnecting = false;

  constructor(
    protected readonly device: BluetoothDevice,
    protected readonly logSource: string,
  ) {
    super();
    this.info = { name: device.name || 'Appareil sans nom' };
    device.addEventListener('gattserverdisconnected', () => void this.handleDisconnect());
  }

  /** Abonnements et configuration propres au profil, appelés à chaque (re)connexion. */
  protected abstract setup(server: BluetoothRemoteGATTServer): Promise<void>;

  async connect(): Promise<void> {
    this.userClosed = false;
    this.setState('connecting');
    try {
      await this.open();
      this.setState('connected');
    } catch (err) {
      this.log('error', `Connexion impossible : ${errMsg(err)}`);
      this.userClosed = true; // pas de reconnexion automatique sur un premier échec
      this.device.gatt?.disconnect();
      this.setState('disconnected');
      throw err;
    }
  }

  async disconnect(): Promise<void> {
    this.userClosed = true;
    this.device.gatt?.disconnect();
    this.setState('disconnected');
  }

  private async open(): Promise<void> {
    if (!this.device.gatt) throw new Error("l'appareil n'expose pas de GATT");
    this.log('info', `Connexion à « ${this.info.name} »…`);
    this.server = await this.device.gatt.connect();
    await this.readDeviceInfo(this.server);
    await this.setup(this.server);
  }

  private async handleDisconnect(): Promise<void> {
    if (this.userClosed || this.reconnecting) return;
    this.reconnecting = true;
    this.log('warn', 'Lien Bluetooth perdu, tentative de reconnexion…');
    this.setState('reconnecting');
    for (const delay of RECONNECT_DELAYS_MS) {
      await sleep(delay);
      if (this.userClosed) break;
      try {
        await this.open();
        this.reconnecting = false;
        this.log('info', 'Reconnecté.');
        this.setState('connected');
        return;
      } catch (err) {
        this.log('warn', `Reconnexion échouée : ${errMsg(err)}`);
      }
    }
    this.reconnecting = false;
    if (!this.userClosed) this.log('error', 'Abandon de la reconnexion. Reconnectez manuellement.');
    this.setState('disconnected');
  }

  private async readDeviceInfo(server: BluetoothRemoteGATTServer): Promise<void> {
    const dis = await server.getPrimaryService(SERVICE.deviceInformation).catch(() => undefined);
    if (dis) {
      const read = async (uuid: string) => {
        try {
          const v = await (await dis.getCharacteristic(uuid)).readValue();
          return new TextDecoder().decode(v.buffer).replace(/\0+$/, '').trim() || undefined;
        } catch {
          return undefined;
        }
      };
      this.info.manufacturer = await read(CHAR.manufacturerName);
      this.info.model = await read(CHAR.modelNumber);
      this.info.firmware = await read(CHAR.firmwareRevision);
      this.info.hardware = await read(CHAR.hardwareRevision);
    }
    try {
      const bat = await server.getPrimaryService(SERVICE.battery);
      this.info.batteryPct = (await (await bat.getCharacteristic(CHAR.batteryLevel)).readValue()).getUint8(0);
    } catch {
      /* pas de service batterie : normal sur un trainer sur secteur */
    }
    const parts = [this.info.manufacturer, this.info.model, this.info.firmware && `fw ${this.info.firmware}`];
    const desc = parts.filter(Boolean).join(' · ');
    if (desc) this.log('info', `Appareil : ${desc}`);
  }

  protected async subscribe(
    service: BluetoothRemoteGATTService,
    uuid: string,
    onValue: (v: DataView) => void,
  ): Promise<BluetoothRemoteGATTCharacteristic> {
    const ch = await service.getCharacteristic(uuid);
    // Le navigateur peut renvoyer le même objet après une reconnexion :
    // on n'ajoute l'écouteur qu'une fois pour ne pas traiter chaque paquet deux fois.
    if (!listened.has(ch)) listened.add(ch);
    else {
      await ch.startNotifications();
      return ch;
    }
    ch.addEventListener('characteristicvaluechanged', (e) => {
      const value = (e.target as BluetoothRemoteGATTCharacteristic).value;
      if (value) onValue(value);
    });
    await ch.startNotifications();
    return ch;
  }

  protected setState(s: ConnState): void {
    if (this.state === s) return;
    this.state = s;
    this.emit('state', s);
  }

  protected log(level: LogLevel, msg: string): void {
    this.emit('log', { t: Date.now(), level, source: this.logSource, msg });
  }
}

const listened = new WeakSet<BluetoothRemoteGATTCharacteristic>();

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Décrit une erreur de façon lisible. Certains navigateurs (Bluefy) rejettent avec
 * une simple valeur (ex. « 2 ») au lieu d'une Error : on le signale tel quel.
 */
export function errMsg(err: unknown): string {
  if (err instanceof Error || err instanceof DOMException) {
    const name = err.name && err.name !== 'Error' ? `${err.name} : ` : '';
    return `${name}${err.message || 'erreur sans message'}`;
  }
  if (err && typeof err === 'object') {
    const o = err as { message?: unknown; name?: unknown };
    if (typeof o.message === 'string' && o.message) return o.message;
    if (typeof o.name === 'string' && o.name) return o.name;
    if (Object.keys(err).length === 0) return 'erreur vide renvoyée par le navigateur';
    try {
      return `erreur non standard ${JSON.stringify(err)}`;
    } catch {
      return 'erreur non standard (objet)';
    }
  }
  return `erreur non standard « ${String(err)} » (${typeof err})`;
}
