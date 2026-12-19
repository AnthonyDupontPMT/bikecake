// Géométrie du monde, sans WebGL : tracé de la boucle au sol, altitude et relief alentour.
// La route suit exactement le profil du parcours : l'altitude à une distance donnée est celle
// que la physique et le trainer utilisent.

import { elevationAt, routeLength, type Route } from '../ride/route';

export interface TrackPoint {
  x: number;
  z: number;
  y: number;
  /** Direction de la route (radians, 0 = +x). */
  heading: number;
}

/** Forme de la boucle (polaire), lisse et fermée. */
const shape = (t: number) => 1 + 0.22 * Math.sin(2 * t) + 0.1 * Math.cos(3 * t + 0.6) + 0.05 * Math.sin(5 * t);

export class Track {
  readonly length: number;
  private readonly xs: Float64Array;
  private readonly zs: Float64Array;
  private readonly n: number;

  constructor(readonly route: Route, n = 4000) {
    this.length = routeLength(route);
    this.n = n;
    // 1) Courbe brute, finement échantillonnée, et sa longueur cumulée.
    const fine = n * 4;
    const px = new Float64Array(fine + 1);
    const pz = new Float64Array(fine + 1);
    const cum = new Float64Array(fine + 1);
    for (let i = 0; i <= fine; i++) {
      const t = (i / fine) * Math.PI * 2;
      const r = shape(t);
      px[i] = Math.cos(t) * r;
      pz[i] = Math.sin(t) * r;
      if (i) cum[i] = cum[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]);
    }
    // 2) Mise à l'échelle : la boucle mesure exactement la longueur du parcours.
    const scale = this.length / cum[fine];
    // 3) Rééchantillonnage à pas constant le long de la route.
    this.xs = new Float64Array(n);
    this.zs = new Float64Array(n);
    let j = 0;
    for (let i = 0; i < n; i++) {
      const target = (i / n) * cum[fine];
      while (cum[j + 1] < target) j++;
      const f = (target - cum[j]) / (cum[j + 1] - cum[j] || 1);
      this.xs[i] = (px[j] + (px[j + 1] - px[j]) * f) * scale;
      this.zs[i] = (pz[j] + (pz[j + 1] - pz[j]) * f) * scale;
    }
  }

  /** Point de la route à une distance parcourue (en boucle). */
  at(distanceM: number): TrackPoint {
    const L = this.length;
    const d = ((distanceM % L) + L) % L;
    const f = (d / L) * this.n;
    const i = Math.floor(f) % this.n;
    const k = (i + 1) % this.n;
    const u = f - Math.floor(f);
    const x = this.xs[i] + (this.xs[k] - this.xs[i]) * u;
    const z = this.zs[i] + (this.zs[k] - this.zs[i]) * u;
    return { x, z, y: elevationAt(this.route, d), heading: Math.atan2(this.zs[k] - this.zs[i], this.xs[k] - this.xs[i]) };
  }

  /** Points régulièrement espacés (pour construire la route en 3D). */
  samples(count: number): TrackPoint[] {
    return Array.from({ length: count }, (_, i) => this.at((i / count) * this.length));
  }

  /** Point de route le plus proche d'un point au sol (recherche par grille, rapide). */
  nearest(x: number, z: number): { dist: number; d: number } {
    const grid = this.grid();
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    let best = Infinity;
    let bestI = 0;
    for (let r = 0; r < 40 && (best === Infinity || r * CELL < Math.sqrt(best) + CELL); r++) {
      for (let gx = cx - r; gx <= cx + r; gx++)
        for (let gz = cz - r; gz <= cz + r; gz++) {
          if (Math.max(Math.abs(gx - cx), Math.abs(gz - cz)) !== r) continue;
          const cell = grid.get(`${gx},${gz}`);
          if (!cell) continue;
          for (const i of cell) {
            const dd = (this.xs[i] - x) ** 2 + (this.zs[i] - z) ** 2;
            if (dd < best) {
              best = dd;
              bestI = i;
            }
          }
        }
    }
    return { dist: Math.sqrt(best), d: (bestI / this.n) * this.length };
  }

  private gridCache?: Map<string, number[]>;
  private grid(): Map<string, number[]> {
    if (this.gridCache) return this.gridCache;
    const g = new Map<string, number[]>();
    for (let i = 0; i < this.n; i++) {
      const key = `${Math.floor(this.xs[i] / CELL)},${Math.floor(this.zs[i] / CELL)}`;
      const list = g.get(key);
      if (list) list.push(i);
      else g.set(key, [i]);
    }
    return (this.gridCache = g);
  }

  bounds() {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < this.n; i++) {
      minX = Math.min(minX, this.xs[i]); maxX = Math.max(maxX, this.xs[i]);
      minZ = Math.min(minZ, this.zs[i]); maxZ = Math.max(maxZ, this.zs[i]);
    }
    return { minX, maxX, minZ, maxZ };
  }
}

const CELL = 100;

/** Bruit de valeur lissé, déterministe (relief et décor reproductibles). */
export function noise2(x: number, z: number): number {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const h = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const sm = (t: number) => t * t * (3 - 2 * t);
  const a = h(xi, zi), b = h(xi + 1, zi), c = h(xi, zi + 1), d = h(xi + 1, zi + 1);
  const u = sm(xf), v = sm(zf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/**
 * Altitude du terrain : collé à la route près d'elle (talus de 12 m), collines au loin.
 * La route reste ainsi toujours posée sur le sol, à la bonne altitude.
 */
export function terrainHeight(track: Track, x: number, z: number): number {
  const { dist, d } = track.nearest(x, z);
  const road = track.at(d).y - 0.4;
  const hills = 110 + 70 * noise2(x / 900, z / 900) + 25 * noise2(x / 260 + 7, z / 260 - 3);
  const t = Math.min(1, Math.max(0, (dist - 12) / 260));
  const k = t * t * (3 - 2 * t);
  return road + (hills - road) * k;
}

/** Générateur pseudo-aléatoire déterministe (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
