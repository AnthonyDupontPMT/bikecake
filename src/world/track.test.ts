import { describe, expect, it } from 'vitest';
import { FRAISIER_LOOP, elevationAt, gradeAt } from '../ride/route';
import { Track, terrainHeight } from './track';

const track = new Track(FRAISIER_LOOP);

describe('Tracé 3D de la boucle', () => {
  it('mesure exactement la longueur du parcours et se referme', () => {
    const pts = track.samples(4000);
    let len = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      len += Math.hypot(b.x - a.x, b.z - a.z);
    }
    expect(len).toBeGreaterThan(9990);
    expect(len).toBeLessThan(10010);
    const s = track.at(0);
    const e = track.at(9999.9);
    expect(Math.hypot(s.x - e.x, s.z - e.z)).toBeLessThan(5);
  });

  it('avance à vitesse constante : 10 m de distance = 10 m au sol', () => {
    for (const d of [100, 2700, 5555, 9000]) {
      const a = track.at(d);
      const b = track.at(d + 10);
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeCloseTo(10, 0);
    }
  });

  it('les montées en 3D sont celles envoyées au trainer', () => {
    for (const d of [100, 1800, 2800, 3200, 4500, 8400]) {
      expect(track.at(d).y).toBeCloseTo(elevationAt(FRAISIER_LOOP, d), 6);
      const pente3d = ((track.at(d + 5).y - track.at(d).y) / 5) * 100;
      expect(pente3d).toBeCloseTo(gradeAt(FRAISIER_LOOP, d), 1);
    }
  });

  it('ne se recoupe pas (la route ne se croise pas elle-même)', () => {
    const pts = track.samples(500);
    for (let i = 0; i < pts.length; i += 5)
      for (let j = i + 25; j < pts.length - 25 + i && j < pts.length; j += 5)
        expect(Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z)).toBeGreaterThan(60);
  });

  it('le terrain porte la route et monte en collines au loin', () => {
    for (const d of [500, 3000, 7000]) {
      const p = track.at(d);
      expect(Math.abs(terrainHeight(track, p.x, p.z) - (p.y - 0.4))).toBeLessThan(0.5);
    }
    expect(track.nearest(track.at(1234).x, track.at(1234).z).d).toBeCloseTo(1234, -1);
  });
});
