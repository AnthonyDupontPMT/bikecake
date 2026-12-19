import { Emitter } from './emitter';
import { speedForPower } from './physics';
import type { CommandResult, ConnState, DeviceInfo, SensorEvents, Target, Trainer, TrainerCapabilities } from './types';

const TICK_MS = 250;

/**
 * Trainer virtuel : un cycliste qui pédale tout seul. Sert à développer
 * l'interface sans matériel, et à tester l'app partout.
 */
export class DemoTrainer extends Emitter<SensorEvents> implements Trainer {
  info: DeviceInfo = { name: 'Trainer de démonstration', manufacturer: 'Roulevent', model: 'Démo' };
  capabilities: TrainerCapabilities = {
    source: 'demo',
    erg: true,
    sim: true,
    resistance: true,
    powerRange: { min: 0, max: 1000, step: 1 },
    resistanceRange: { min: 0, max: 100, step: 1 },
  };
  state: ConnState = 'disconnected';
  target: Target = { kind: 'free' };

  private timer?: ReturnType<typeof setInterval>;
  private power = 0;
  private cadence = 0;
  private hr = 92;
  private distance = 0;
  private t = 0;

  async connect(): Promise<void> {
    this.setState('connecting');
    this.log('info', 'Démarrage du trainer de démonstration.');
    await new Promise((r) => setTimeout(r, 300));
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.setState('connected');
  }

  async disconnect(): Promise<void> {
    clearInterval(this.timer);
    this.setState('disconnected');
  }

  async setTarget(t: Target): Promise<CommandResult> {
    this.target = t;
    this.log('info', `Consigne : ${JSON.stringify(t)}`);
    return { ok: true, message: 'succès' };
  }

  private tick(): void {
    this.t += TICK_MS / 1000;
    const noise = () => (Math.random() - 0.5) * 2;
    const grade = this.target.kind === 'sim' ? this.target.gradePct : 0;
    let wantPower: number;
    let wantCadence = 88 - Math.max(0, grade) * 1.5;
    switch (this.target.kind) {
      case 'erg':
        wantPower = this.target.watts;
        wantCadence = 90;
        break;
      case 'resistance':
        wantPower = 70 + this.target.level * 3;
        break;
      default:
        // Le cycliste virtuel force davantage en montée, comme un vrai.
        wantPower = 165 + grade * 22 + Math.sin(this.t / 9) * 15;
    }
    wantPower = Math.max(0, Math.min(1000, wantPower));
    this.power += (wantPower - this.power) * 0.25;
    this.cadence += (wantCadence - this.cadence) * 0.2;
    this.hr += (95 + this.power * 0.32 - this.hr) * 0.01;
    const power = Math.max(0, Math.round(this.power + noise() * 6));
    const speedMs = speedForPower(power, grade);
    this.distance += speedMs * (TICK_MS / 1000);
    this.emit('metrics', {
      powerW: power,
      cadenceRpm: Math.max(0, Math.round(this.cadence + noise() * 1.5)),
      speedKmh: speedMs * 3.6,
      heartRateBpm: Math.round(this.hr),
      distanceM: Math.round(this.distance),
    });
  }

  private setState(s: ConnState): void {
    this.state = s;
    this.emit('state', s);
  }

  private log(level: 'info', msg: string): void {
    this.emit('log', { t: Date.now(), level, source: 'démo', msg });
  }
}
