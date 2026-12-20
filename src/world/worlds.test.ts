import { describe, expect, it } from 'vitest';
import { ROUTES, WORLDS, gradeAt, routeLength, worldOf } from '../ride/route';
import { Track, terrainHeight } from './track';

const byWorld = (w: string) => ROUTES.filter((r) => worldOf(r) === w);

describe('mondes', () => {
  it('chaque monde a au moins deux routes', () => {
    for (const w of WORLDS) expect(byWorld(w.id).length).toBeGreaterThanOrEqual(2);
  });

  it('des pentes réalistes partout (entre −9 % et +9 %)', () => {
    for (const r of ROUTES) {
      for (let d = 0; d < routeLength(r); d += 50) {
        const g = gradeAt(r, d);
        expect(Math.abs(g)).toBeLessThan(9);
      }
    }
  });

  it('la route repose toujours sur le sol, et jamais dans l’eau', () => {
    for (const r of ROUTES) {
      const t = new Track(r);
      for (let d = 0; d < t.length; d += 97) {
        const p = t.at(d);
        expect(Math.abs(terrainHeight(t, p.x, p.z) - (p.y - 0.4))).toBeLessThan(0.6);
        expect(p.y).toBeGreaterThan(t.seaLevel);
      }
    }
  });

  it('ville presque plate ; côte avec de la mer ; montagne avec de vrais sommets', () => {
    const ville = new Track(byWorld('ville')[0]);
    const cote = new Track(byWorld('cote')[0]);
    const mont = new Track(byWorld('montagne')[0]);
    const span = (t: Track, f: (x: number, z: number) => number) => {
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < 400; i++) {
        const a = (i / 400) * Math.PI * 2, rr = t.radius * (0.5 + (i % 7) / 4);
        const y = f(t.cx + Math.cos(a) * rr, t.cz + Math.sin(a) * rr);
        if (Number.isNaN(y)) continue;
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
      return { lo, hi };
    };
    // ville : loin de la route et hors du port, quelques mètres de relief seulement
    const land = span(ville, (x, z) => (ville.coast(x, z) < 0 && ville.nearest(x, z, 200).dist > 150 ? terrainHeight(ville, x, z) : NaN));
    expect(land.hi - land.lo).toBeLessThan(8);
    // côte : une partie du monde est sous la mer
    const c = span(cote, (x, z) => terrainHeight(cote, x, z) - cote.seaLevel);
    expect(c.lo).toBeLessThan(-5);
    expect(c.hi).toBeGreaterThan(20);
    // montagne : des sommets à plus de 400 m au-dessus du point bas de la route
    const m = span(mont, (x, z) => terrainHeight(mont, x, z) - mont.base);
    expect(m.hi).toBeGreaterThan(400);
  });
});
