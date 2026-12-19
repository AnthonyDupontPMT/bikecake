// Lecteur d'entraînement : fait avancer le temps, donne la cible, gère pause et saut de bloc.

import { expand, stepIndexAt, targetWatts, totalDuration, type Step, type Workout } from './model';

export type PlayerState = 'running' | 'paused' | 'done';

export class WorkoutPlayer {
  readonly steps: Step[];
  readonly total: number;
  elapsedS = 0;
  state: PlayerState = 'running';
  /** Facteur d'intensité réglable pendant la séance (1 = 100 %). */
  intensity = 1;
  /** Puissance mesurée, une valeur par seconde de séance (pour le test FTP et le bilan). */
  readonly powerLog: number[] = [];
  private acc = 0;

  constructor(readonly workout: Workout, readonly ftp: number) {
    this.steps = expand(workout);
    this.total = totalDuration(this.steps);
  }

  tick(dt: number, powerW: number | undefined): void {
    if (this.state !== 'running') return;
    this.elapsedS = Math.min(this.total, this.elapsedS + dt);
    this.acc += dt;
    while (this.acc >= 1) {
      this.acc -= 1;
      this.powerLog.push(powerW ?? 0);
    }
    if (this.elapsedS >= this.total) this.state = 'done';
  }

  get stepIndex(): number {
    return stepIndexAt(this.steps, this.elapsedS);
  }
  get step(): Step | undefined {
    return this.steps[this.stepIndex];
  }
  get nextStep(): Step | undefined {
    return this.steps[this.stepIndex + 1];
  }
  get stepRemainingS(): number {
    const s = this.step;
    return s ? s.startS + s.durationS - this.elapsedS : 0;
  }
  /** Cible ERG en watts, ou null (roue libre, fin). */
  get targetW(): number | null {
    if (this.state === 'done') return null;
    return targetWatts(this.workout, this.steps, this.elapsedS, this.ftp, this.intensity);
  }

  pause(): void {
    if (this.state === 'running') this.state = 'paused';
  }
  resume(): void {
    if (this.state === 'paused') this.state = 'running';
  }
  /** Passe au bloc suivant (ou termine). */
  skip(): void {
    const s = this.step;
    if (!s) return;
    this.elapsedS = s.startS + s.durationS;
    if (this.elapsedS >= this.total) this.state = 'done';
  }
  setIntensity(x: number): void {
    this.intensity = Math.min(1.5, Math.max(0.5, Math.round(x * 100) / 100));
  }
}

/** Meilleure moyenne glissante sur `window` secondes. */
export function bestAverage(log: number[], window: number): number {
  if (log.length < window) return 0;
  let sum = 0;
  for (let i = 0; i < window; i++) sum += log[i];
  let best = sum;
  for (let i = window; i < log.length; i++) {
    sum += log[i] - log[i - window];
    best = Math.max(best, sum);
  }
  return best / window;
}

/** FTP estimée d'un test en rampe : 75 % de la meilleure minute. */
export const ftpFromRamp = (log: number[]) => Math.round(bestAverage(log, 60) * 0.75);
