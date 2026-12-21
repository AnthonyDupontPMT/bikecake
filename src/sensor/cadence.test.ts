import { describe, expect, it } from 'vitest';
import { CadenceDetector, estimatePower } from './cadence';

/** Téléphone sur la cuisse : la gravité tourne de ±35° à chaque tour, plus un peu de bruit. */
function ride(d: CadenceDetector, rpm: number, seconds: number, hz = 60, from = 0, noise = 0.6) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  for (let i = 0; i < seconds * hz; i++) {
    const t = from + (i * 1000) / hz;
    const a = 0.6 * Math.sin((2 * Math.PI * rpm * t) / 60000);
    d.push(t, 9.81 * Math.sin(a) + noise * rnd(), 9.81 * Math.cos(a) + noise * rnd(), 0.8 * Math.sin((4 * Math.PI * rpm * t) / 60000) + noise * rnd());
  }
  return from + seconds * 1000;
}

describe('cadence au téléphone', () => {
  for (const rpm of [45, 70, 90, 110]) {
    it(`${rpm} tr/min retrouvés à ±3`, () => {
      const d = new CadenceDetector();
      const end = ride(d, rpm, 8);
      const r = d.read(end);
      expect(Math.abs(r.rpm - rpm)).toBeLessThanOrEqual(3);
      expect(r.quality).toBeGreaterThan(0.5);
    });
  }
  it('immobile : 0', () => {
    const d = new CadenceDetector();
    for (let i = 0; i < 600; i++) d.push(i * 16, 0.02, 9.81, 0.01);
    expect(d.read(600 * 16).rpm).toBe(0);
  });
  it('bruit sans rythme : 0', () => {
    const d = new CadenceDetector();
    let seed = 3;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 6;
    for (let i = 0; i < 600; i++) d.push(i * 16, rnd(), 9.81 + rnd(), rnd());
    expect(d.read(600 * 16).rpm).toBe(0);
  });
  it('suit un changement de rythme', () => {
    const d = new CadenceDetector();
    let t = ride(d, 60, 8);
    t = ride(d, 95, 8, 60, t);
    expect(Math.abs(d.read(t).rpm - 95)).toBeLessThanOrEqual(3);
  });
  it('puissance estimée : 150 W à 90 tr/min sur le plat (75 kg), plus en montée, 0 à l’arrêt', () => {
    expect(estimatePower(90, 0)).toBe(150);
    expect(estimatePower(90, 5)).toBeGreaterThan(200);
    expect(estimatePower(0, 0)).toBe(0);
    expect(estimatePower(60, 0)).toBeLessThan(80);
  });
});
