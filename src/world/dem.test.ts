import { describe, expect, it } from 'vitest';
import { chooseZoom, decodeTerrarium, tileOf, toLatLon } from './dem';
import { Track, terrainHeight } from './track';
import type { Route } from '../ride/route';

describe('relief réel (tuiles Terrarium)', () => {
  it('trouve la bonne tuile (Montréal, zoom 12)', () => {
    const [x, y] = tileOf(45.5017, -73.5673, 12);
    expect(Math.floor(x)).toBe(1210);
    expect(Math.floor(y)).toBe(1465); // (1 − ln(tan φ + sec φ)/π)/2 × 4096 = 1465,3
  });

  it('repère local ↔ latitude/longitude (même projection que l’import GPX)', () => {
    const geo = { lat0: 45, lon0: 6 };
    const [lat, lon] = toLatLon(geo, 1000, -2000); // 1 km à l'est, 2 km au nord
    expect(lat).toBeCloseTo(45 + 2000 / 111195, 4);
    expect(lon).toBeCloseTo(6 + 1000 / (111195 * Math.cos((45 * Math.PI) / 180)), 4);
  });

  it('choisit le zoom le plus fin qui tient en 16 tuiles', () => {
    expect(chooseZoom(45.49, 45.51, -73.58, -73.55)).toBe(13); // ~2 km
    const z = chooseZoom(45.2, 45.8, -74, -73.2); // ~60 km
    expect(z).toBeLessThan(11);
    const [x0, y0] = tileOf(45.8, -74, z);
    const [x1, y1] = tileOf(45.2, -73.2, z);
    expect((Math.floor(x1) - Math.floor(x0) + 1) * (Math.floor(y1) - Math.floor(y0) + 1)).toBeLessThanOrEqual(16);
  });

  it('décode les pixels (R × 256 + G + B / 256 − 32768)', () => {
    const px = new Uint8ClampedArray([128, 100, 128, 255]);
    expect(decodeTerrarium(px, 1)[0]).toBeCloseTo(128 * 256 + 100 + 0.5 - 32768, 5);
  });

  it('raccorde le vrai terrain à la route : sol à la route dessous, relief réel (décalé) au loin', () => {
    // Route droite de 2 km vers l'est, à 500 m ; le relief réel : 450 m + pente vers le nord, 30 m sous la route GPS
    const route: Route = { id: 'gpx-t', name: 't', points: [[0, 500], [2000, 500]], loop: false, shape: Array.from({ length: 101 }, (_, i) => [i * 20, 0] as [number, number]), geo: { lat0: 45, lon0: 6 } };
    const track = new Track(route);
    const dem = (x: number, z: number) => 470 - 0.05 * z - 0 * x; // nord = z négatif : ça monte vers le nord
    expect(track.setDem(dem)).toBe(true);
    // sous la route : altitude de la route
    expect(terrainHeight(track, 1000, 0)).toBeCloseTo(499.6, 1);
    // à 1 km au nord : relief réel + écart mesuré le long de la route (500 − 0,4 − 470 = 29,6)
    expect(terrainHeight(track, 1000, -1000)).toBeCloseTo(470 + 50 + 29.6, 0);
    // la pente réelle est conservée
    expect(terrainHeight(track, 1000, -1500) - terrainHeight(track, 1000, -1000)).toBeCloseTo(25, 0);
  });

  it('zone mal couverte : on garde le relief inventé', () => {
    const route: Route = { id: 'gpx-u', name: 'u', points: [[0, 100], [1000, 100]], loop: false, shape: [[0, 0], [1000, 0]], geo: { lat0: 0, lon0: 0 } };
    const track = new Track(route);
    expect(track.setDem(() => NaN)).toBe(false);
    expect(track.hasDem).toBe(false);
  });
});
