import { BleSensor, errMsg, sleep } from './bleSensor';
import {
  OP,
  OP_NAMES,
  RESULT,
  RESULT_NAMES,
  describeStatus,
  encodeRequestControl,
  encodeSimulation,
  encodeStart,
  encodeTargetPower,
  encodeTargetResistance,
  parseControlPointResponse,
  parseFeatures,
  parseIndoorBikeData,
  parsePowerRange,
  parseResistanceRange,
  toHex,
} from './ftms';
import { cadenceFromCrank, parseCyclingPower, speedFromWheel, type CyclingPowerSample } from './profiles';
import { CHAR, SERVICE } from './uuids';
import { isIOS } from './platform';
import type { CommandResult, Target, Trainer, TrainerCapabilities } from './types';

const RESPONSE_TIMEOUT_MS = 4000;
const RAW_PACKETS_TO_LOG = 5;

/** Paramètres physiques envoyés avec la pente en mode simulation. */
export const SIM_DEFAULTS = { crr: 0.004, cw: 0.51, windMps: 0 };

export interface RequestOptions {
  /** Montre tous les appareils à proximité (diagnostic si le trainer n'apparaît pas). */
  acceptAll?: boolean;
  bluetooth?: Bluetooth;
  /** Force le comportement iOS/Bluefy (pour les tests). */
  ios?: boolean;
  /** Appelé si le premier essai échoue et qu'on retente avec des filtres simplifiés. */
  onRetry?: (err: unknown) => void;
}

/** L'utilisateur a fermé le sélecteur sans choisir (Chrome : NotFoundError « … cancelled … »). */
export function isCancel(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'NotFoundError' && /cancel/i.test(err.message);
}

/**
 * Home trainer connecté par Web Bluetooth.
 * FTMS en priorité (lecture + contrôle ERG / pente / résistance) ;
 * repli en lecture seule sur Cycling Power si le trainer n'expose pas FTMS.
 */
export class BleTrainer extends BleSensor implements Trainer {
  capabilities: TrainerCapabilities = { source: 'ftms', erg: false, sim: false, resistance: false };
  target: Target = { kind: 'free' };

  private controlPoint?: BluetoothRemoteGATTCharacteristic;
  private queue: Promise<unknown> = Promise.resolve();
  private pending?: { op: number; resolve: (result: number) => void };
  private rawLogged = 0;
  private lastCrank?: { revs: number; time: number; at: number };
  private lastWheel?: { revs: number; time: number; at: number };

  static async request(opts: RequestOptions = {}): Promise<BleTrainer> {
    const bt = opts.bluetooth ?? (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth;
    if (!bt || typeof bt.requestDevice !== 'function') {
      throw new Error("ce navigateur n'a pas Web Bluetooth (sur iPad, utilisez Bluefy)");
    }
    const optionalServices = [
      SERVICE.fitnessMachine,
      SERVICE.cyclingPower,
      SERVICE.cyclingSpeedCadence,
      SERVICE.deviceInformation,
      SERVICE.battery,
    ];
    if (opts.acceptAll) {
      return new BleTrainer(await bt.requestDevice({ acceptAllDevices: true, optionalServices }), 'trainer');
    }
    const byService = [{ services: [SERVICE.fitnessMachine] }, { services: [SERVICE.cyclingPower] }];
    // Filtres en « OU » : le service FTMS annoncé, ou un nom Van Rysel au cas où le trainer
    // n'annonce pas ses services. Sur iOS, Bluefy affiche une liste vide dès qu'un filtre
    // par nom est présent : on s'en tient aux services (sinon, « Tous les appareils »).
    const full: RequestDeviceOptions = {
      filters: (opts.ios ?? isIOS())
        ? byService
        : [
            ...byService,
            { namePrefix: 'Van Rysel' },
            { namePrefix: 'VAN RYSEL' },
            { namePrefix: 'VanRysel' },
            { namePrefix: 'D100' },
            { namePrefix: 'D500' },
          ],
      optionalServices,
    };
    try {
      return new BleTrainer(await bt.requestDevice(full), 'trainer');
    } catch (err) {
      if (isCancel(err)) throw err;
      opts.onRetry?.(err);
      // Second essai, minimal : seulement les services, sans filtres de nom.
      const simple: RequestDeviceOptions = { filters: byService, optionalServices };
      return new BleTrainer(await bt.requestDevice(simple), 'trainer');
    }
  }

  protected async setup(server: BluetoothRemoteGATTServer): Promise<void> {
    this.pending = undefined;
    this.rawLogged = 0;
    const ftms = await server.getPrimaryService(SERVICE.fitnessMachine).catch(() => undefined);
    if (ftms) {
      await this.setupFtms(ftms);
      return;
    }
    const cps = await server.getPrimaryService(SERVICE.cyclingPower).catch(() => undefined);
    if (cps) {
      this.log('warn', 'Pas de service FTMS : lecture seule via Cycling Power (pas de contrôle ERG ni de pente).');
      this.capabilities = { source: 'cps', erg: false, sim: false, resistance: false };
      await this.subscribe(cps, CHAR.cyclingPowerMeasurement, (v) => this.onCyclingPower(v));
      return;
    }
    throw new Error("ni FTMS (0x1826) ni Cycling Power (0x1818) n'ont été trouvés sur cet appareil");
  }

  private async setupFtms(ftms: BluetoothRemoteGATTService): Promise<void> {
    const caps: TrainerCapabilities = { source: 'ftms', erg: false, sim: false, resistance: false };
    try {
      const f = parseFeatures(await (await ftms.getCharacteristic(CHAR.fitnessMachineFeature)).readValue());
      caps.features = f;
      caps.erg = f.target.power;
      caps.sim = f.target.indoorBikeSimulation;
      caps.resistance = f.target.resistance;
      this.log(
        'info',
        `FTMS : ERG ${yn(caps.erg)}, pente ${yn(caps.sim)}, résistance ${yn(caps.resistance)}, ` +
          `cadence ${yn(f.machine.cadence)}, puissance ${yn(f.machine.powerMeasurement)}`,
      );
    } catch (err) {
      // Certains trainers n'exposent pas la caractéristique : on tente quand même.
      this.log('warn', `Fonctions FTMS illisibles (${errMsg(err)}) ; on suppose ERG et pente disponibles.`);
      caps.erg = caps.sim = true;
    }
    try {
      caps.powerRange = parsePowerRange(await (await ftms.getCharacteristic(CHAR.supportedPowerRange)).readValue());
      this.log('info', `Plage ERG : ${caps.powerRange.min}–${caps.powerRange.max} W (pas ${caps.powerRange.step} W)`);
    } catch {
      /* optionnel */
    }
    try {
      caps.resistanceRange = parseResistanceRange(
        await (await ftms.getCharacteristic(CHAR.supportedResistanceLevelRange)).readValue(),
      );
    } catch {
      /* optionnel */
    }
    this.capabilities = caps;

    await this.subscribe(ftms, CHAR.indoorBikeData, (v) => this.onIndoorBikeData(v));
    try {
      await this.subscribe(ftms, CHAR.fitnessMachineStatus, (v) => this.log('info', `Statut trainer : ${describeStatus(v)}`));
    } catch {
      /* optionnel */
    }
    try {
      this.controlPoint = await this.subscribe(ftms, CHAR.fitnessMachineControlPoint, (v) => this.onControlPointResponse(v));
    } catch (err) {
      this.controlPoint = undefined;
      caps.erg = caps.sim = caps.resistance = false;
      this.log('warn', `Point de contrôle indisponible (${errMsg(err)}) : lecture seule.`);
      return;
    }

    const ctrl = await this.command(encodeRequestControl());
    if (!ctrl.ok) this.log('warn', `Le trainer refuse le contrôle : ${ctrl.message}`);
    await this.command(encodeStart()); // certains trainers l'exigent ; un refus est sans gravité
    if (this.target.kind !== 'free') {
      this.log('info', 'Réapplication de la consigne précédente.');
      await this.setTarget(this.target);
    }
  }

  async setTarget(t: Target): Promise<CommandResult> {
    this.target = t;
    const caps = this.capabilities;
    if (caps.source !== 'ftms' || !this.controlPoint) {
      return { ok: false, message: 'Trainer en lecture seule : pas de contrôle possible.' };
    }
    switch (t.kind) {
      case 'free':
        // « Libre » = simulation à plat, ce qui sort aussi du mode ERG.
        return caps.sim ? this.command(encodeSimulation({ gradePct: 0, ...SIM_DEFAULTS })) : this.command(encodeTargetResistance(0));
      case 'erg': {
        const r = caps.powerRange;
        const watts = r ? Math.min(r.max, Math.max(r.min, t.watts)) : t.watts;
        return this.command(encodeTargetPower(watts));
      }
      case 'sim':
        return this.command(encodeSimulation({ gradePct: t.gradePct, ...SIM_DEFAULTS }));
      case 'resistance':
        return this.command(encodeTargetResistance(t.level));
    }
  }

  /** Envoie une commande au point de contrôle, une à la fois, et attend l'accusé. */
  private command(bytes: Bytes): Promise<CommandResult> {
    const job = async (): Promise<CommandResult> => {
      let res = await this.exchange(bytes);
      // Contrôle perdu (ex. après une coupure) : on le redemande puis on réessaie une fois.
      if (res.code === RESULT.controlNotPermitted && bytes[0] !== OP.requestControl) {
        await this.exchange(encodeRequestControl());
        await sleep(100);
        res = await this.exchange(bytes);
      }
      return { ok: res.ok, message: res.message };
    };
    const p = this.queue.then(job, job);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private async exchange(bytes: Bytes): Promise<CommandResult & { code?: number }> {
    const cp = this.controlPoint;
    if (!cp) return { ok: false, message: 'Point de contrôle indisponible.' };
    const op = bytes[0];
    const name = OP_NAMES[op] ?? `op 0x${op.toString(16)}`;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const response = new Promise<number | 'timeout'>((resolve) => {
      this.pending = { op, resolve };
      timer = setTimeout(() => resolve('timeout'), RESPONSE_TIMEOUT_MS);
    });
    try {
      if (typeof cp.writeValueWithResponse === 'function') await cp.writeValueWithResponse(bytes);
      else await (cp as BluetoothRemoteGATTCharacteristic).writeValue(bytes);
    } catch (err) {
      clearTimeout(timer);
      this.pending = undefined;
      this.log('error', `${name} : écriture refusée (${errMsg(err)})`);
      return { ok: false, message: errMsg(err) };
    }
    const result = await response;
    clearTimeout(timer);
    this.pending = undefined;
    if (result === 'timeout') {
      this.log('warn', `${name} : pas d'accusé du trainer (envoyé quand même).`);
      return { ok: true, message: 'envoyé, sans accusé' };
    }
    const label = RESULT_NAMES[result] ?? `code ${result}`;
    if (result === RESULT.success) {
      this.log('info', `${name} : ${label} [${toHex(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength))}]`);
      return { ok: true, message: label, code: result };
    }
    this.log('warn', `${name} : ${label}`);
    return { ok: false, message: label, code: result };
  }

  private onControlPointResponse(v: DataView): void {
    const res = parseControlPointResponse(v);
    if (res && this.pending && this.pending.op === res.requestOp) this.pending.resolve(res.result);
  }

  private onIndoorBikeData(v: DataView): void {
    if (this.rawLogged < RAW_PACKETS_TO_LOG) {
      this.rawLogged++;
      this.log('data', `Indoor Bike Data : ${toHex(v)}`);
    }
    const d = parseIndoorBikeData(v);
    this.emit('metrics', {
      powerW: d.powerW,
      cadenceRpm: d.cadenceRpm,
      speedKmh: d.speedKmh,
      heartRateBpm: d.heartRateBpm || undefined,
      distanceM: d.distanceM,
    });
  }

  private onCyclingPower(v: DataView): void {
    if (this.rawLogged < RAW_PACKETS_TO_LOG) {
      this.rawLogged++;
      this.log('data', `Cycling Power : ${toHex(v)}`);
    }
    const s: CyclingPowerSample = parseCyclingPower(v);
    const now = Date.now();
    let cadenceRpm: number | undefined;
    let speedKmh: number | undefined;
    if (s.crank) {
      if (this.lastCrank && s.crank.time !== this.lastCrank.time) {
        cadenceRpm = cadenceFromCrank(this.lastCrank, s.crank) ?? undefined;
        this.lastCrank = { ...s.crank, at: now };
      } else if (!this.lastCrank) {
        this.lastCrank = { ...s.crank, at: now };
      } else if (now - this.lastCrank.at > 2500) {
        cadenceRpm = 0; // plus de tour de manivelle depuis 2,5 s
      }
    }
    if (s.wheel) {
      if (this.lastWheel && s.wheel.time !== this.lastWheel.time) {
        speedKmh = speedFromWheel(this.lastWheel, s.wheel) ?? undefined;
        this.lastWheel = { ...s.wheel, at: now };
      } else if (!this.lastWheel) {
        this.lastWheel = { ...s.wheel, at: now };
      } else if (now - this.lastWheel.at > 2500) {
        speedKmh = 0;
      }
    }
    this.emit('metrics', { powerW: s.powerW, cadenceRpm, speedKmh });
  }
}

type Bytes = Uint8Array<ArrayBuffer>;

const yn = (b: boolean) => (b ? 'oui' : 'non');
