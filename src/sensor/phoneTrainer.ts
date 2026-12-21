import { Emitter } from '../ble/emitter';
import { speedForPower } from '../ble/physics';
import type { CommandResult, ConnState, DeviceInfo, SensorEvents, Target, Trainer, TrainerCapabilities } from '../ble/types';
import { estimatePower } from './cadence';
import { SensorLinkClient, type LinkKey } from './link';

const TICK_MS = 250;
/** Sans nouvelle du téléphone depuis ce délai : on considère qu'il ne pédale plus. */
const STALE_MS = 4000;

/**
 * « Trainer » sans trainer : la cadence vient d'un téléphone sur la cuisse (voir cadence.ts), relayée par le
 * serveur ; la puissance est ESTIMÉE à partir de la cadence, de la pente et des vitesses (aucun capteur).
 */
export class PhoneTrainer extends Emitter<SensorEvents> implements Trainer {
  info: DeviceInfo = { name: 'Téléphone capteur', manufacturer: 'BikeCake', model: 'Cadence par le téléphone, puissance estimée' };
  capabilities: TrainerCapabilities = { source: 'phone', erg: false, sim: true, resistance: false };
  state: ConnState = 'disconnected';
  target: Target = { kind: 'free' };
  /** Le téléphone est-il relié en ce moment ? */
  sensorOn = false;
  onSensor: (on: boolean) => void = () => undefined;

  private link: SensorLinkClient;
  private timer?: ReturnType<typeof setInterval>;
  private rpm = 0;
  private rpmAt = 0;
  private shownRpm = 0;
  private distance = 0;

  constructor(
    readonly key: LinkKey,
    private readonly weightKg = 75,
    makeSocket?: (url: string) => WebSocket,
  ) {
    super();
    this.link = new SensorLinkClient(key, 'display', makeSocket);
    this.link.onStatus = (s) => this.setState(s === 'open' ? 'connected' : s === 'connecting' ? (this.state === 'connected' ? 'reconnecting' : 'connecting') : 'disconnected');
    this.link.onMessage = (m) => {
      if (m.t === 'sensor') {
        this.sensorOn = m.on === true;
        this.log(this.sensorOn ? 'Téléphone capteur relié.' : 'Téléphone capteur parti.');
        this.onSensor(this.sensorOn);
      } else if (m.t === 'c' && typeof m.rpm === 'number') {
        this.rpm = m.rpm;
        this.rpmAt = Date.now();
        if (!this.sensorOn) {
          this.sensorOn = true;
          this.onSensor(true);
        }
      }
    };
  }

  async connect(): Promise<void> {
    this.setState('connecting');
    this.link.start();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  async disconnect(): Promise<void> {
    clearInterval(this.timer);
    this.link.stop();
    this.setState('disconnected');
  }

  async setTarget(t: Target): Promise<CommandResult> {
    this.target = t;
    return { ok: true, message: 'pente prise en compte dans l’estimation' };
  }

  private tick(): void {
    const fresh = Date.now() - this.rpmAt < STALE_MS;
    const want = fresh ? this.rpm : 0;
    this.shownRpm += (want - this.shownRpm) * 0.35;
    const rpm = Math.round(this.shownRpm);
    const grade = this.target.kind === 'sim' ? this.target.gradePct : 0;
    const power = estimatePower(rpm, grade, this.weightKg);
    const speedMs = power > 0 ? speedForPower(power, grade) : 0;
    this.distance += speedMs * (TICK_MS / 1000);
    this.emit('metrics', { powerW: power, cadenceRpm: rpm, speedKmh: speedMs * 3.6, distanceM: Math.round(this.distance) });
  }

  private setState(s: ConnState): void {
    if (s === this.state) return;
    this.state = s;
    this.emit('state', s);
  }

  private log(msg: string): void {
    this.emit('log', { t: Date.now(), level: 'info', source: 'téléphone', msg });
  }
}
