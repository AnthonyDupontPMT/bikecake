// Zwift Click (v1 et v2) en Web Bluetooth : ses boutons + et − passent les vitesses de BikeCake.
//
// Implémentation propre à BikeCake, écrite à partir des FAITS du protocole (identifiants Bluetooth,
// octets de la poignée de main, numéros de champs), documentés publiquement par des projets de
// rétro-ingénierie (ex. le README de github.com/ajchellew/zwiftplay). Aucun code de ces projets
// n'est repris (licences : BikeControl/SwiftControl non commerciale ou GPL-3.0, zwiftplay sans licence).
//
// Fonctionnement : on écrit « RideOn » (sans clé publique) sur la caractéristique SYNC_RX ; le Click
// répond alors en clair. Ses notifications commencent par un type d'un octet, suivi d'un message
// protobuf :
//   0x37 (Click v1) : champ 1 = bouton +, champ 2 = bouton −, valeur 0 = APPUYÉ, 1 = relâché
//                     (protobuf : un champ absent vaut 0, donc « appuyé »).
//   0x23 (Click v2, Zwift Ride) : champ 1 = masque de boutons, un bit À 0 = bouton APPUYÉ ;
//                     + = 0x1000 (SHFT_UP_R), − = 0x100 (SHFT_UP_L).
//   0x19 : batterie (2e octet du message, en %). 0x15 : message vide (rien ne se passe).

import { BleSensor, errMsg } from './bleSensor';
import { SERVICE, uuid } from './uuids';

export const ZWIFT_SERVICE = '00000001-19ca-4651-86e5-fa29dcdd09d1';
export const ZWIFT_RIDE_SERVICE = uuid(0xfc82);
export const ZWIFT_ASYNC = '00000002-19ca-4651-86e5-fa29dcdd09d1';
export const ZWIFT_SYNC_RX = '00000003-19ca-4651-86e5-fa29dcdd09d1';
export const ZWIFT_SYNC_TX = '00000004-19ca-4651-86e5-fa29dcdd09d1';
export const RIDE_ON = [0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e];

export const MSG = { click: 0x37, ride: 0x23, battery: 0x19, empty: 0x15 } as const;
export const RIDE_MASK = { plus: 0x1000, minus: 0x100 } as const;

export interface ClickButtons {
  plus: boolean;
  minus: boolean;
}

/** Lit les champs « varint » d'un message protobuf (les seuls utilisés ici). */
export function readVarintFields(bytes: Uint8Array, from = 0): Map<number, number> {
  const out = new Map<number, number>();
  let i = from;
  const varint = (): number => {
    let v = 0;
    let mul = 1;
    for (let k = 0; k < 10 && i < bytes.length; k++) {
      const b = bytes[i++];
      v += (b & 0x7f) * mul;
      mul *= 128;
      if (!(b & 0x80)) break;
    }
    return v;
  };
  while (i < bytes.length) {
    const key = varint();
    const field = Math.floor(key / 8);
    const wire = key & 7;
    if (wire === 0) out.set(field, varint());
    else if (wire === 2) i += varint(); // sous-message (palettes analogiques) : ignoré
    else if (wire === 5) i += 4;
    else if (wire === 1) i += 8;
    else break;
  }
  return out;
}

export type ClickEvent =
  | { kind: 'buttons'; buttons: ClickButtons }
  | { kind: 'battery'; pct: number }
  | { kind: 'hello'; version: 'v1' | 'v2' | 'inconnue' }
  | { kind: 'other'; type: number };

/** Décode une notification du Click (caractéristique ASYNC ou SYNC_TX). */
export function parseClick(bytes: Uint8Array): ClickEvent {
  if (bytes.length >= 6 && RIDE_ON.every((b, k) => bytes[k] === b)) {
    const v = bytes[6] === 0x01 ? 'v1' : bytes[6] === 0x02 ? 'v2' : 'inconnue';
    return { kind: 'hello', version: v };
  }
  const type = bytes[0];
  if (type === MSG.click) {
    const f = readVarintFields(bytes, 1);
    return { kind: 'buttons', buttons: { plus: (f.get(1) ?? 0) === 0, minus: (f.get(2) ?? 0) === 0 } };
  }
  if (type === MSG.ride) {
    const f = readVarintFields(bytes, 1);
    const map = f.get(1);
    if (map === undefined) return { kind: 'other', type };
    return { kind: 'buttons', buttons: { plus: (map & RIDE_MASK.plus) === 0, minus: (map & RIDE_MASK.minus) === 0 } };
  }
  if (type === MSG.battery && bytes.length >= 3) return { kind: 'battery', pct: bytes[2] };
  return { kind: 'other', type };
}

/** Transforme l'état des boutons en appuis : seulement au moment où un bouton s'enfonce. */
export class ShiftDetector {
  private last: ClickButtons = { plus: false, minus: false };
  push(b: ClickButtons): (1 | -1)[] {
    const out: (1 | -1)[] = [];
    if (b.plus && !this.last.plus) out.push(1);
    if (b.minus && !this.last.minus) out.push(-1);
    this.last = b;
    return out;
  }
}

const RAW_TO_LOG = 6;

/** Le Zwift Click, connecté en Web Bluetooth. `onShift` reçoit +1 / −1 à chaque appui. */
export class ZwiftClick extends BleSensor {
  version: 'v1' | 'v2' | 'inconnue' | null = null;
  private detector = new ShiftDetector();
  private rawLogged = 0;
  onShift: (dir: 1 | -1) => void = () => undefined;
  /** Appelé quand la version ou la batterie change (pour rafraîchir l'affichage). */
  onUpdate: () => void = () => undefined;

  static async request(opts: { acceptAll?: boolean; bluetooth?: Bluetooth } = {}): Promise<ZwiftClick> {
    const bt = opts.bluetooth ?? (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth;
    if (!bt || typeof bt.requestDevice !== 'function') throw new Error("ce navigateur n'a pas Web Bluetooth (sur iPad, utilisez Bluefy)");
    const optionalServices = [ZWIFT_SERVICE, ZWIFT_RIDE_SERVICE, SERVICE.battery, SERVICE.deviceInformation];
    const device = opts.acceptAll
      ? await bt.requestDevice({ acceptAllDevices: true, optionalServices })
      : await bt.requestDevice({ filters: [{ services: [ZWIFT_SERVICE] }, { services: [ZWIFT_RIDE_SERVICE] }], optionalServices });
    return new ZwiftClick(device, 'click');
  }

  protected async setup(server: BluetoothRemoteGATTServer): Promise<void> {
    this.detector = new ShiftDetector();
    this.rawLogged = 0;
    const service =
      (await server.getPrimaryService(ZWIFT_RIDE_SERVICE).catch(() => undefined)) ??
      (await server.getPrimaryService(ZWIFT_SERVICE).catch(() => undefined));
    if (!service) {
      throw new Error(
        'service Zwift introuvable : ce n’est pas un Click, ou c’est un Click v2 verrouillé (il doit d’abord être déverrouillé dans l’app Zwift), ou son firmware est à mettre à jour (Zwift Companion)',
      );
    }
    const onValue = (v: DataView) => this.onData(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    await this.subscribe(service, ZWIFT_ASYNC, onValue);
    await this.subscribe(service, ZWIFT_SYNC_TX, onValue);
    const rx = await service.getCharacteristic(ZWIFT_SYNC_RX);
    const hello = Uint8Array.from(RIDE_ON);
    try {
      if (typeof rx.writeValueWithoutResponse === 'function') await rx.writeValueWithoutResponse(hello);
      else await rx.writeValue(hello);
    } catch (err) {
      throw new Error(`poignée de main refusée par le Click (${errMsg(err)})`);
    }
    this.log('info', 'Click : « RideOn » envoyé, en attente de sa réponse. Appuyez sur + ou −.');
  }

  private onData(bytes: Uint8Array): void {
    if (this.rawLogged < RAW_TO_LOG) {
      this.rawLogged++;
      this.log('data', `Click : ${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ')}`);
    }
    const ev = parseClick(bytes);
    if (ev.kind === 'hello') {
      this.version = ev.version;
      this.log('info', `Click ${ev.version === 'inconnue' ? '' : ev.version + ' '}prêt.`);
      this.onUpdate();
    } else if (ev.kind === 'battery') {
      if (this.info.batteryPct !== ev.pct) {
        this.info.batteryPct = ev.pct;
        this.onUpdate();
      }
    } else if (ev.kind === 'buttons') {
      for (const dir of this.detector.push(ev.buttons)) {
        this.log('info', `Click : bouton ${dir > 0 ? '+' : '−'}`);
        this.onShift(dir);
      }
    }
  }
}
