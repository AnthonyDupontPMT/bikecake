import { describe, expect, it } from 'vitest';
import { FRAISIER_LOOP, elevationAt, gradeAt, routeLength } from '../ride/route';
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

  it('les montées en 3D suivent le profil envoyé au trainer, accentuées à l’affichage (×2,2)', () => {
    const base = Math.min(...FRAISIER_LOOP.points.map((p) => p[1]));
    expect(track.vScale).toBe(2.2);
    for (const d of [100, 1800, 2800, 3200, 4500, 8400]) {
      expect(track.at(d).y).toBeCloseTo(base + (elevationAt(FRAISIER_LOOP, d) - base) * 2.2, 6);
      const pente3d = ((track.at(d + 5).y - track.at(d).y) / 5) * 100;
      expect(pente3d / 2.2).toBeCloseTo(gradeAt(FRAISIER_LOOP, d), 1);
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

describe('Autres routes', () => {
  it('chaque route d’origine a sa propre boucle, à la bonne longueur, sans croisement', async () => {
    const { ROUTES, routeLength } = await import('../ride/route');
    for (const r of ROUTES) {
      const t = new Track(r);
      const pts = t.samples(400);
      let len = 0;
      for (let i = 0; i < pts.length; i++) len += Math.hypot(pts[(i + 1) % 400].x - pts[i].x, pts[(i + 1) % 400].z - pts[i].z);
      expect(Math.abs(len - routeLength(r)) / routeLength(r)).toBeLessThan(0.01);
      for (let i = 0; i < 400; i += 4)
        for (let j = i + 20; j < 400 && j < 380 + i; j += 4)
          expect(Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z)).toBeGreaterThan(40);
    }
  });

  it('une route GPX garde son tracé réel et n’est pas refermée', async () => {
    const { parseGpx } = await import('../ride/gpx');
    const { createRequire } = await import('node:module');
    const { makeGpx } = createRequire(import.meta.url)('../../e2e/fixtures/make-gpx.cjs');
    const r = parseGpx(makeGpx(), 'g');
    const t = new Track(r);
    expect(t.closed).toBe(false);
    const a = t.at(0);
    expect(Math.hypot(a.x - r.shape![0][0], a.z - r.shape![0][1])).toBeLessThan(1);
    const end = t.at(routeLength(r) - 1);
    const last = r.shape![r.shape!.length - 1];
    expect(Math.hypot(end.x - last[0], end.z - last[1])).toBeLessThan(25);
    expect(t.at(3500).y).toBeCloseTo(elevationAt(r, 3500), 6);
  });
});

describe('recherche du point de route le plus proche', () => {
  it('donne le même résultat qu’une recherche exhaustive, et s’arrête au-delà de maxDist', () => {
    const track = new Track(FRAISIER_LOOP);
    const pts = track.samples(2000);
    const b = track.bounds();
    let seed = 3;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let n = 0; n < 300; n++) {
      const x = b.minX - 1200 + rnd() * (b.maxX - b.minX + 2400);
      const z = b.minZ - 1200 + rnd() * (b.maxZ - b.minZ + 2400);
      let best = Infinity;
      for (const p of pts) best = Math.min(best, Math.hypot(p.x - x, p.z - z));
      const r = track.nearest(x, z);
      expect(r.dist).toBeLessThanOrEqual(best + 1e-6); // la grille a des points plus fins que l'échantillon
      expect(r.dist).toBeGreaterThan(best - 3);
      const lim = track.nearest(x, z, 272);
      if (r.dist <= 272) expect(lim.dist).toBeCloseTo(r.dist, 6);
      else expect(lim.dist).toBe(Infinity);
    }
  });
});
