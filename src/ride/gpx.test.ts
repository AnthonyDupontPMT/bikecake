import { describe, expect, it } from 'vitest';
import { GpxError, mainClimb, parseGpx } from './gpx';
import { climbPerLap, gradeAt, routeLength } from './route';
// eslint-disable-next-line @typescript-eslint/no-require-imports
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { makeGpx } = require('../../e2e/fixtures/make-gpx.cjs');

describe('Import GPX', () => {
  const r = parseGpx(makeGpx(), 'g1');
    expect(r.geo && Number.isFinite(r.geo.lat0) && Number.isFinite(r.geo.lon0)).toBe(true); // origine gardée pour le relief réel

  it('mesure la distance réelle et garde le nom', () => {
    expect(r.name).toBe('Ma montée du dimanche');
    expect(routeLength(r)).toBeGreaterThan(8900);
    expect(routeLength(r)).toBeLessThan(9100);
    expect(r.loop).toBe(false);
    expect(r.source).toBe('gpx');
  });

  it('lisse le bruit GPS : pentes proches des vraies', () => {
    expect(gradeAt(r, 3500)).toBeGreaterThan(4);
    expect(gradeAt(r, 3500)).toBeLessThan(9);
    expect(gradeAt(r, 6500)).toBeLessThan(-7);
    for (let d = 0; d < routeLength(r); d += 20) expect(Math.abs(gradeAt(r, d))).toBeLessThanOrEqual(20.01);
    expect(climbPerLap(r)).toBeGreaterThan(240);
    expect(climbPerLap(r)).toBeLessThan(330); // le bruit n'ajoute pas de faux dénivelé
  });

  it('trouve la montée principale comme segment', () => {
    const seg = r.segments![0];
    expect(seg.name).toBe('Montée principale');
    expect(seg.startM).toBeGreaterThan(1300);
    expect(seg.startM).toBeLessThan(1700);
    expect(seg.endM).toBeGreaterThan(5300);
    expect(seg.endM).toBeLessThan(5700);
  });

  it('garde le tracé réel au sol, à l’échelle', () => {
    const s = r.shape!;
    let len = 0;
    for (let i = 1; i < s.length; i++) len += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
    expect(len / routeLength(r)).toBeGreaterThan(0.97);
    expect(len / routeLength(r)).toBeLessThan(1.03);
  });

  it('reconnaît une boucle', () => {
    const xml = `<gpx><trk><trkseg>${Array.from({ length: 200 }, (_, i) => {
      const t = (i / 199) * Math.PI * 2;
      return `<trkpt lat="${45 + Math.sin(t) * 0.01}" lon="${-73 + Math.cos(t) * 0.014 - 0.014}"><ele>${100 + 20 * Math.sin(t)}</ele></trkpt>`;
    }).join('')}</trkseg></trk></gpx>`;
    const loop = parseGpx(xml, 'b');
    expect(loop.loop).toBe(true);
  });

  it('refuse les fichiers inutilisables, avec une raison claire', () => {
    expect(() => parseGpx('<kml></kml>')).toThrow(GpxError);
    expect(() => parseGpx('<gpx><trk><trkseg><trkpt lat="45" lon="-73"/><trkpt lat="45.1" lon="-73"/></trkseg></trk></gpx>')).toThrow(/altitude/);
    expect(() => parseGpx('<gpx><trk><trkseg><trkpt lat="45" lon="-73"><ele>1</ele></trkpt><trkpt lat="45.001" lon="-73"><ele>1</ele></trkpt></trkseg></trk></gpx>')).toThrow(/courte/);
  });

  it('pas de montée sur le plat', () => {
    expect(mainClimb({ id: 'p', name: 'p', points: [[0, 10], [5000, 15], [10000, 12]] })).toBeNull();
  });
});
