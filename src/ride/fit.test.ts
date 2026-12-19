import { describe, expect, it } from 'vitest';
// SDK officiel Garmin : utilisé seulement ici, pour vérifier nos fichiers (pas livré dans l'app).
import { Decoder, Stream } from '@garmin/fitsdk';
import { encodeFit, fitCrc } from './fit';
import type { Ride, RideSample } from './recorder';

function makeRide(seconds: number, opts: { pauseAt?: number; noHr?: boolean } = {}): Ride {
  const t0 = Date.UTC(2026, 11, 20, 9, 0, 0);
  const samples: RideSample[] = [];
  let d = 0;
  let t = t0;
  for (let i = 0; i < seconds; i++) {
    if (opts.pauseAt === i) t += 60_000; // pause d'une minute
    const speed = 9 + Math.sin(i / 10);
    d += speed;
    samples.push({
      t,
      powerW: 200 + (i % 10),
      cadenceRpm: i % 7 === 0 ? undefined : 88,
      heartRateBpm: opts.noHr ? undefined : 130 + (i % 5),
      speedMs: speed,
      distanceM: d,
      altitudeM: 120 + i * 0.1,
    });
    t += 1000;
  }
  return { id: 'r1', name: 'Test', startedAt: t0, samples };
}

function decode(bytes: Uint8Array) {
  const stream = Stream.fromByteArray(Array.from(bytes));
  const decoder = new Decoder(stream);
  expect(decoder.isFIT()).toBe(true);
  expect(decoder.checkIntegrity()).toBe(true);
  const { messages, errors } = decoder.read({ convertDateTimesToDates: false });
  expect(errors).toEqual([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return messages as Record<string, any[]>;
}

describe('Fichier FIT', () => {
  it('passe le contrôle d’intégrité du SDK officiel et décrit une sortie vélo virtuelle', () => {
    const m = decode(encodeFit(makeRide(120)));
    expect(m.fileIdMesgs[0]).toMatchObject({ type: 'activity', manufacturer: 'development' });
    expect(m.recordMesgs).toHaveLength(120);
    const r = m.recordMesgs[10];
    expect(r.power).toBe(200);
    expect(r.heartRate).toBe(130);
    expect(r.cadence).toBe(88);
    expect(r.speed).toBeCloseTo(9 + Math.sin(1), 2);
    expect(r.altitude).toBeCloseTo(121, 1);
    expect(m.recordMesgs[7].cadence).toBeUndefined(); // valeur absente = invalide, pas 0
    const s = m.sessionMesgs[0];
    expect(s).toMatchObject({ sport: 'cycling', subSport: 'virtualActivity', numLaps: 1 });
    expect(s.totalTimerTime).toBeCloseTo(119, 0);
    expect(s.totalDistance).toBeCloseTo(m.recordMesgs[119].distance, 0);
    expect(s.avgPower).toBe(205); // 204,5 arrondi
    expect(s.maxPower).toBe(209);
    expect(m.lapMesgs).toHaveLength(1);
    expect(m.activityMesgs[0]).toMatchObject({ numSessions: 1 });
  });

  it('marque les pauses par des événements arrêt/départ et ne les compte pas', () => {
    const m = decode(encodeFit(makeRide(60, { pauseAt: 30 })));
    const timer = m.eventMesgs.filter((e: { event: string }) => e.event === 'timer').map((e: { eventType: string }) => e.eventType);
    expect(timer).toEqual(['start', 'stopAll', 'start', 'stopAll']);
    expect(m.sessionMesgs[0].totalTimerTime).toBeCloseTo(58, 0);
    expect(m.sessionMesgs[0].totalElapsedTime).toBeCloseTo(119, 0);
  });

  it('fonctionne sans cardio', () => {
    const m = decode(encodeFit(makeRide(30, { noHr: true })));
    expect(m.recordMesgs[0].heartRate).toBeUndefined();
    expect(m.sessionMesgs[0].avgHeartRate).toBeUndefined();
  });

  it('tient une sortie de 3 h', () => {
    const bytes = encodeFit(makeRide(3 * 3600));
    expect(bytes.length).toBeLessThan(400_000);
    const m = decode(bytes);
    expect(m.recordMesgs).toHaveLength(3 * 3600);
  });

  it('calcule le CRC FIT de référence', () => {
    // En-tête FIT standard : son CRC doit annuler le contrôle.
    const h = Uint8Array.from([14, 0x20, 0x54, 0x08, 0, 0, 0, 0, 0x2e, 0x46, 0x49, 0x54]);
    const crc = fitCrc(h);
    expect(fitCrc(Uint8Array.from([...h, crc & 0xff, crc >> 8]))).toBe(0);
  });

  it('refuse une sortie vide', () => {
    expect(() => encodeFit({ id: 'x', name: 'x', startedAt: 0, samples: [] })).toThrow();
  });
});
