import { describe, expect, it } from 'vitest';
import {
  encodeSimulation,
  encodeTargetPower,
  encodeTargetResistance,
  parseControlPointResponse,
  parseFeatures,
  parseIndoorBikeData,
  parsePowerRange,
} from './ftms';
import { cadenceFromCrank, parseCyclingPower, parseHeartRate } from './profiles';
import { powerForSpeed, speedForPower } from './physics';

const dv = (...bytes: number[]) => new DataView(Uint8Array.from(bytes).buffer);

describe('Indoor Bike Data', () => {
  it('décode vitesse, cadence et puissance', () => {
    // flags 0x0044 : cadence (bit 2) + puissance (bit 6), vitesse présente (bit 0 = 0)
    const d = parseIndoorBikeData(dv(0x44, 0x00, 0xb8, 0x0b, 0xb4, 0x00, 0xfa, 0x00));
    expect(d).toEqual({ speedKmh: 30, cadenceRpm: 90, powerW: 250 });
  });

  it('respecte le bit « More Data » (pas de vitesse) et lit distance, résistance, FC, temps', () => {
    // flags : bit0 + bit2 + bit4 + bit5 + bit6 + bit9 + bit11 = 0x0A75
    const d = parseIndoorBikeData(
      dv(0x75, 0x0a, 0xa0, 0x00, 0x10, 0x27, 0x00, 0x05, 0x00, 0x2c, 0x01, 0x8c, 0x3c, 0x00),
    );
    expect(d).toEqual({
      cadenceRpm: 80,
      distanceM: 10000,
      resistanceLevel: 5,
      powerW: 300,
      heartRateBpm: 140,
      elapsedS: 60,
    });
  });

  it('saute correctement le bloc énergie (5 octets)', () => {
    // flags : bit6 (puissance) + bit8 (énergie) + bit9 (FC) ; vitesse présente
    const d = parseIndoorBikeData(dv(0x40, 0x03, 0x10, 0x0e, 0x96, 0x00, 0x20, 0x00, 0xff, 0xff, 0xff, 0x7d));
    expect(d.speedKmh).toBeCloseTo(36);
    expect(d.powerW).toBe(150);
    expect(d.energyKcal).toBe(32);
    expect(d.heartRateBpm).toBe(125);
  });
});

describe('Fonctions et plages', () => {
  it('lit les cibles prises en charge', () => {
    // machine : cadence (1) + puissance (14) ; cibles : résistance (2), puissance (3), simulation (13)
    const f = parseFeatures(dv(0x02, 0x40, 0x00, 0x00, 0x0c, 0x20, 0x00, 0x00));
    expect(f.machine.cadence).toBe(true);
    expect(f.machine.powerMeasurement).toBe(true);
    expect(f.target).toMatchObject({ resistance: true, power: true, indoorBikeSimulation: true, cadence: false });
  });

  it('lit la plage de puissance', () => {
    expect(parsePowerRange(dv(0x00, 0x00, 0xe8, 0x03, 0x01, 0x00))).toEqual({ min: 0, max: 1000, step: 1 });
  });
});

describe('Commandes du point de contrôle', () => {
  it('encode une puissance ERG', () => {
    expect([...encodeTargetPower(215)]).toEqual([0x05, 0xd7, 0x00]);
  });

  it('encode une pente avec vent, crr et cw', () => {
    expect([...encodeSimulation({ gradePct: 5.5, windMps: 0, crr: 0.004, cw: 0.51 })]).toEqual([
      0x11, 0x00, 0x00, 0x26, 0x02, 0x28, 0x33,
    ]);
  });

  it('encode une pente négative', () => {
    const b = encodeSimulation({ gradePct: -3 });
    expect(new DataView(b.buffer).getInt16(3, true)).toBe(-300);
  });

  it('encode une résistance (résolution 0,1)', () => {
    expect([...encodeTargetResistance(12.5)]).toEqual([0x04, 125]);
  });

  it('lit un accusé', () => {
    expect(parseControlPointResponse(dv(0x80, 0x05, 0x01))).toEqual({ requestOp: 5, result: 1 });
    expect(parseControlPointResponse(dv(0x05, 0x01))).toBeNull();
  });
});

describe('Profils secondaires', () => {
  it('cardio 8 et 16 bits', () => {
    expect(parseHeartRate(dv(0x00, 0x48))).toBe(72);
    expect(parseHeartRate(dv(0x01, 0x2c, 0x01))).toBe(300);
  });

  it('Cycling Power avec données de manivelle et cadence', () => {
    // flags bit5 (manivelle) ; 200 W ; 10 tours à t=1024
    const s = parseCyclingPower(dv(0x20, 0x00, 0xc8, 0x00, 0x0a, 0x00, 0x00, 0x04));
    expect(s).toEqual({ powerW: 200, crank: { revs: 10, time: 1024 } });
    // 3 tours en 2 s => 90 rpm, avec débordement du compteur de temps
    expect(cadenceFromCrank({ revs: 0xffff, time: 0xfc00 }, { revs: 2, time: 0x0400 })).toBeCloseTo(90);
  });
});

describe('Physique', () => {
  it('speedForPower inverse powerForSpeed', () => {
    for (const grade of [-4, 0, 6]) {
      const v = speedForPower(250, grade);
      expect(powerForSpeed(v, grade)).toBeCloseTo(250, 3);
    }
  });

  it('donne une vitesse plausible à plat', () => {
    const kmh = speedForPower(200, 0) * 3.6;
    expect(kmh).toBeGreaterThan(30);
    expect(kmh).toBeLessThan(38);
  });
});
