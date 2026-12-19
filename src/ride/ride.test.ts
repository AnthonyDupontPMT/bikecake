import { describe, expect, it } from 'vitest';
import { DEFAULT_RIDER, speedForPower, stepSpeed } from '../ble/physics';
import { FRAISIER_LOOP, climbPerLap, elevationAt, gradeAt, lapsDone, routeLength } from './route';
import { Recorder, summarize } from './recorder';

describe('Moteur de ride', () => {
  it('converge vers la vitesse d’équilibre', () => {
    let v = 0;
    for (let i = 0; i < 1200; i++) v = stepSpeed(v, 200, 0, 0.25);
    expect(v).toBeCloseTo(speedForPower(200, 0), 1);
  });
  it('ralentit en montée et accélère en descente sans pédaler', () => {
    let up = 10;
    let down = 5;
    for (let i = 0; i < 40; i++) {
      up = stepSpeed(up, 200, 8, 0.25);
      down = stepSpeed(down, 0, -6, 0.25);
    }
    expect(up).toBeLessThan(8);
    expect(down).toBeGreaterThan(7);
  });
  it('reste à l’arrêt sans puissance sur le plat', () => {
    expect(stepSpeed(0, 0, 0, 0.25)).toBe(0);
  });
  it('l’aspiration (−30 % de traînée) fait rouler plus vite à puissance égale', () => {
    let solo = 0;
    let abri = 0;
    for (let i = 0; i < 2400; i++) {
      solo = stepSpeed(solo, 200, 0, 0.25);
      abri = stepSpeed(abri, 200, 0, 0.25, { ...DEFAULT_RIDER, cda: DEFAULT_RIDER.cda * 0.7 });
    }
    expect(abri * 3.6).toBeGreaterThan(solo * 3.6 + 3); // ≈ +4 km/h
  });
  it('un cycliste plus lourd monte moins vite', () => {
    let light = 0;
    let heavy = 0;
    for (let i = 0; i < 2000; i++) {
      light = stepSpeed(light, 250, 6, 0.25, { ...DEFAULT_RIDER, massKg: 65 });
      heavy = stepSpeed(heavy, 250, 6, 0.25, { ...DEFAULT_RIDER, massKg: 100 });
    }
    expect(light).toBeGreaterThan(heavy * 1.3);
  });
});

describe('Parcours', () => {
  it('donne pente et altitude, en boucle', () => {
    expect(routeLength(FRAISIER_LOOP)).toBe(10000);
    expect(gradeAt(FRAISIER_LOOP, 2800)).toBeCloseTo(5.25, 2); // 2600→3000 m : +21 m
    expect(elevationAt(FRAISIER_LOOP, 10000 + 2800)).toBeCloseTo(elevationAt(FRAISIER_LOOP, 2800), 6);
    expect(lapsDone(FRAISIER_LOOP, 25_000)).toBe(2);
    expect(gradeAt(FRAISIER_LOOP, 0)).toBeGreaterThanOrEqual(0);
  });
  it('a des pentes réalistes (−6 % … +7 %) et revient à son altitude de départ', () => {
    for (let d = 0; d < 10000; d += 50) {
      expect(gradeAt(FRAISIER_LOOP, d)).toBeLessThan(7.5);
      expect(gradeAt(FRAISIER_LOOP, d)).toBeGreaterThan(-6.5);
    }
    const p = FRAISIER_LOOP.points;
    expect(p[0][1]).toBe(p[p.length - 1][1]);
    expect(climbPerLap(FRAISIER_LOOP)).toBe(87);
  });
});

describe('Enregistreur', () => {
  it('prend un échantillon par seconde, mesure la distance depuis le départ', () => {
    const r = new Recorder();
    r.start(0, 500);
    for (let t = 0; t <= 10_000; t += 250) r.add({ t, powerW: 200, speedMs: 10, engineDistanceM: 500 + t / 100 });
    expect(r.ride!.samples).toHaveLength(11);
    expect(r.ride!.samples[10].distanceM).toBe(100);
  });
  it('n’enregistre rien en pause, ni la distance roulée pendant la pause', () => {
    const r = new Recorder();
    r.start(0, 0);
    r.add({ t: 0, powerW: 100, speedMs: 5, engineDistanceM: 0 });
    r.add({ t: 1000, powerW: 100, speedMs: 5, engineDistanceM: 5 });
    r.pause();
    expect(r.add({ t: 2000, powerW: 100, speedMs: 5, engineDistanceM: 10 })).toBe(false);
    r.resume(300);
    r.add({ t: 60_000, powerW: 100, speedMs: 5, engineDistanceM: 305 });
    const ride = r.stop()!;
    expect(ride.samples.map((s) => s.distanceM)).toEqual([0, 5, 10]);
    const sum = summarize(ride);
    expect(sum.movingS).toBe(1); // la pause de 59 s ne compte pas
    expect(sum.elapsedS).toBe(60);
  });
  it('résume la sortie', () => {
    const r = new Recorder();
    r.start(0, 0);
    for (let i = 0; i <= 60; i++) r.add({ t: i * 1000, powerW: i < 30 ? 100 : 300, heartRateBpm: 140, speedMs: 8, engineDistanceM: i * 8, altitudeM: 100 + (i < 30 ? i : 30) });
    const s = summarize(r.stop()!);
    expect(s.distanceM).toBe(480);
    expect(s.maxPowerW).toBe(300);
    expect(s.workKj).toBeCloseTo((29 * 100 + 31 * 300) / 1000, 1);
    expect(s.climbM).toBe(30);
    expect(s.avgHr).toBe(140);
  });
  it('ignore un nom qui n’est pas du texte (ex. un événement de clic)', () => {
    const r = new Recorder();
    const ride = r.start(Date.UTC(2026, 0, 1, 20), 0, undefined, { type: 'click' } as unknown as string);
    expect(ride.name).toMatch(/^Sortie BikeCake/);
    expect(() => JSON.stringify(ride)).not.toThrow();
  });
  it('reprend une sortie sauvegardée là où elle s’était arrêtée', () => {
    const r = new Recorder();
    r.start(0, 0);
    for (let i = 0; i < 5; i++) r.add({ t: i * 1000, speedMs: 5, engineDistanceM: i * 5 });
    const saved = JSON.parse(JSON.stringify(r.ride));
    const r2 = new Recorder();
    r2.restore(saved, 9999);
    expect(r2.state).toBe('paused');
    r2.resume(9999);
    r2.add({ t: 100_000, speedMs: 5, engineDistanceM: 10_004 });
    expect(r2.ride!.samples.at(-1)!.distanceM).toBe(25);
  });
});
