// Géométrie du monde, sans WebGL : tracé de la boucle au sol, altitude et relief alentour.
// La route suit exactement le profil du parcours : l'altitude à une distance donnée est celle
// que la physique et le trainer utilisent.

import { elevationAt, routeLength, worldOf, type Route, type WorldId } from '../ride/route';
import type { DemSampler } from './dem';

export interface TrackPoint {
  x: number;
  z: number;
  y: number;
  /** Direction de la route (radians, 0 = +x). */
  heading: number;
}

/** Forme d'une boucle générée (polaire), lisse et fermée, propre à chaque route. */
function polarShape(id: string) {
  if (id === 'fraisier') return (t: number) => 1 + 0.22 * Math.sin(2 * t) + 0.1 * Math.cos(3 * t + 0.6) + 0.05 * Math.sin(5 * t);
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const r = rng(h);
  const a2 = 0.12 + r() * 0.15, p2 = r() * 6, a3 = 0.05 + r() * 0.08, p3 = r() * 6, a5 = r() * 0.04;
  return (t: number) => 1 + a2 * Math.sin(2 * t + p2) + a3 * Math.cos(3 * t + p3) + a5 * Math.sin(5 * t);
}

export class Track {
  readonly length: number;
  private readonly xs: Float64Array;
  private readonly zs: Float64Array;
  private readonly n: number;

  /** Boucle fermée (sinon aller simple). */
  readonly closed: boolean;
  /**
   * Exagération verticale de l'affichage : sur nos routes, 80 m de dénivelé sur 10 km ne se voient presque pas
   * à l'échelle réelle (comme dans les jeux de vélo, on accentue). Les pentes ressenties et affichées, elles,
   * restent celles de la route. Routes GPX : échelle réelle (le relief réel les entoure).
   */
  readonly vScale: number;
  private readonly baseY: number;
  /** Monde de la route : son relief et son décor. */
  readonly world: WorldId;
  /** Centre et rayon du tracé (le monde côtier place la mer d'un côté). */
  readonly cx: number;
  readonly cz: number;
  readonly radius: number;
  /** Altitude affichée de la mer (monde côtier) : sous le point le plus bas de la route. */
  readonly seaLevel: number;
  /** Facteur appliqué au tracé d'origine (≈ 1 pour une route GPX). */
  shapeScale = 1;
  /** Relief réel (routes GPX) : altitude du sol, et décalage pour l'aligner sur l'altitude de la route. */
  private dem?: DemSampler;
  private demOffsets?: Float32Array;
  private demOffset = 0;
  private static readonly OFFSET_STEP = 50;

  constructor(readonly route: Route, n = 4000) {
    this.length = routeLength(route);
    // Montagne : les cols sont déjà hauts, on accentue moins
    this.vScale = route.source === 'gpx' ? 1 : worldOf(route) === 'montagne' ? 1.5 : 2.2;
    this.baseY = Math.min(...route.points.map((p) => p[1]));
    this.closed = route.loop !== false;
    this.world = route.source === 'gpx' ? 'vallon' : worldOf(route);
    this.seaLevel = this.baseY - 2.5;
    // Une boucle « réelle » (GPX) garde son tracé ; une boucle générée est fermée par construction.
    this.n = n;
    // 1) Courbe brute (tracé GPX, ou forme générée), et sa longueur cumulée.
    let px: Float64Array;
    let pz: Float64Array;
    if (route.shape && route.shape.length > 1) {
      px = Float64Array.from(route.shape, (p) => p[0]);
      pz = Float64Array.from(route.shape, (p) => p[1]);
    } else {
      const shape = polarShape(route.id);
      const fine = n * 4;
      px = new Float64Array(fine + 1);
      pz = new Float64Array(fine + 1);
      for (let i = 0; i <= fine; i++) {
        const t = (i / fine) * Math.PI * 2;
        const r = shape(t);
        px[i] = Math.cos(t) * r;
        pz[i] = Math.sin(t) * r;
      }
    }
    const fine = px.length - 1;
    const cum = new Float64Array(fine + 1);
    for (let i = 1; i <= fine; i++) cum[i] = cum[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]);
    // 2) Mise à l'échelle : la boucle mesure exactement la longueur du parcours.
    const scale = this.length / cum[fine];
    this.shapeScale = scale;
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
    let sx = 0, sz = 0;
    for (let i = 0; i < n; i++) { sx += this.xs[i]; sz += this.zs[i]; }
    this.cx = sx / n;
    this.cz = sz / n;
    let r = 0;
    for (let i = 0; i < n; i++) r = Math.max(r, Math.hypot(this.xs[i] - this.cx, this.zs[i] - this.cz));
    this.radius = r || 1;
  }

  /** Altitude affichée la plus basse de la route (repère des reliefs inventés). */
  get base() {
    return this.baseY;
  }

  /**
   * Monde côtier : position par rapport au rivage, de −1 (terres) à +1 (large). La mer est à l'est,
   * avec une côte découpée (caps et anses).
   */
  coast(x: number, z: number): number {
    const u = (x - this.cx) / this.radius;
    // Côte : la mer couvre le tiers est ; ville : seulement un bassin portuaire à l'est
    return u - (this.world === 'ville' ? 0.7 : 0.25) + (this.world === 'ville' ? 0.12 : 0.35) * (noise2(x / 520 + 3, z / 520 - 8) - 0.5) + 0.15 * (noise2(x / 150, z / 150) - 0.5);
  }

  /** Point de la route à une distance parcourue (en boucle). */
  at(distanceM: number): TrackPoint {
    const L = this.length;
    const d = ((distanceM % L) + L) % L;
    const f = (d / L) * this.n;
    const i = Math.floor(f) % this.n;
    // Aller simple : pas de raccord entre l'arrivée et le départ.
    const k = this.closed ? (i + 1) % this.n : Math.min(i + 1, this.n - 1);
    const back = !this.closed && k === i ? i - 1 : i;
    const u = f - Math.floor(f);
    const x = this.xs[i] + (this.xs[k] - this.xs[i]) * u;
    const z = this.zs[i] + (this.zs[k] - this.zs[i]) * u;
    const h = k === i ? Math.atan2(this.zs[i] - this.zs[back], this.xs[i] - this.xs[back]) : Math.atan2(this.zs[k] - this.zs[i], this.xs[k] - this.xs[i]);
    return { x, z, y: this.baseY + (elevationAt(this.route, d) - this.baseY) * this.vScale, heading: h };
  }

  /** Points régulièrement espacés (pour construire la route en 3D). */
  samples(count: number): TrackPoint[] {
    return Array.from({ length: count }, (_, i) => this.at((i / count) * this.length));
  }

  /**
   * Point de route le plus proche d'un point au sol (recherche par grille, rapide).
   * maxDist : au-delà, on s'arrête et on répond dist = Infinity (le relief n'en a pas besoin).
   */
  nearest(x: number, z: number, maxDist = Infinity): { dist: number; d: number } {
    const grid = this.grid();
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    let best = Infinity;
    let bestI = -1;
    const visit = (gx: number, gz: number) => {
      const cell = grid.get(key(gx, gz));
      if (!cell) return;
      for (const i of cell) {
        const dx = this.xs[i] - x, dz = this.zs[i] - z;
        const dd = dx * dx + dz * dz;
        if (dd < best) {
          best = dd;
          bestI = i;
        }
      }
    };
    // Anneaux de cellules de plus en plus loin ; un anneau à r cellules est à plus de (r − 1)·CELL.
    for (let r = 0; r < 40; r++) {
      if ((r - 1) * CELL > maxDist) break;
      if (best !== Infinity && (r - 1) * CELL > Math.sqrt(best)) break;
      if (r === 0) visit(cx, cz);
      else
        for (let k = -r; k <= r; k++) {
          visit(cx + k, cz - r);
          visit(cx + k, cz + r);
          if (k > -r && k < r) {
            visit(cx - r, cz + k);
            visit(cx + r, cz + k);
          }
        }
    }
    if (bestI < 0 || Math.sqrt(best) > maxDist) return { dist: Infinity, d: 0 };
    return { dist: Math.sqrt(best), d: (bestI / this.n) * this.length };
  }

  private gridCache?: Map<number, number[]>;
  private grid(): Map<number, number[]> {
    if (this.gridCache) return this.gridCache;
    const g = new Map<number, number[]>();
    for (let i = 0; i < this.n; i++) {
      const k = key(Math.floor(this.xs[i] / CELL), Math.floor(this.zs[i] / CELL));
      const list = g.get(k);
      if (list) list.push(i);
      else g.set(k, [i]);
    }
    return (this.gridCache = g);
  }

  /**
   * Branche le relief réel. Les altitudes GPS de la route et celles des tuiles ne coïncident jamais :
   * on mesure l'écart le long de la route (tous les 50 m) pour y raccorder le terrain.
   */
  setDem(dem: DemSampler) {
    const n = Math.max(2, Math.ceil(this.length / Track.OFFSET_STEP) + 1);
    const offs = new Float32Array(n);
    const ok: number[] = [];
    for (let i = 0; i < n; i++) {
      const p = this.at(Math.min(this.length, i * Track.OFFSET_STEP));
      const g = dem(p.x / this.shapeScale, p.z / this.shapeScale);
      offs[i] = Number.isFinite(g) ? p.y - 0.4 - g : NaN;
      if (Number.isFinite(offs[i])) ok.push(offs[i]);
    }
    if (ok.length < n / 2) return false; // zone mal couverte : on garde le relief inventé
    ok.sort((a, b) => a - b);
    this.demOffset = ok[Math.floor(ok.length / 2)];
    for (let i = 0; i < n; i++) if (!Number.isFinite(offs[i])) offs[i] = this.demOffset;
    this.dem = dem;
    this.demOffsets = offs;
    return true;
  }

  get hasDem() {
    return !!this.dem;
  }

  /** Altitude du sol réel, raccordée à la route ; NaN hors de la zone téléchargée. */
  demGround(x: number, z: number, dist: number, d: number): number {
    const raw = this.dem!(x / this.shapeScale, z / this.shapeScale);
    if (!Number.isFinite(raw)) return NaN;
    if (dist >= 400) return raw + this.demOffset;
    const offs = this.demOffsets!;
    const f = Math.min(offs.length - 1, d / Track.OFFSET_STEP);
    const i = Math.floor(f);
    const local = offs[i] + (offs[Math.min(offs.length - 1, i + 1)] - offs[i]) * (f - i);
    const t = Math.min(1, Math.max(0, (dist - 30) / 370));
    const k = t * t * (3 - 2 * t);
    return raw + local + (this.demOffset - local) * k;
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
/** Clé numérique d'une cellule de grille (plus rapide qu'une chaîne). */
const key = (gx: number, gz: number) => (gx + 32768) * 65536 + (gz + 32768);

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
  if (track.hasDem) {
    // Relief réel : talus de 12 m le long de la route, raccord sur 40 m, puis le vrai terrain
    const { dist, d } = track.nearest(x, z, 400);
    const ground = track.demGround(x, z, dist, d);
    if (Number.isFinite(ground)) {
      if (dist >= 40) return ground;
      const road = track.at(d).y - 0.4;
      const t = Math.min(1, Math.max(0, (dist - 12) / 28));
      return road + (ground - road) * t * t * (3 - 2 * t);
    }
  }
  const hills = worldHills(track, x, z);
  // Au-delà de la zone de raccord, le relief ne dépend plus de la route : inutile de chercher le point le plus proche.
  const blend = BLEND[track.world];
  const flat = track.world === 'ville' ? 30 : 12;
  const { dist, d } = track.nearest(x, z, flat + blend);
  if (dist >= flat + blend) return hills;
  const road = track.at(d).y - 0.4;
  const t = Math.min(1, Math.max(0, (dist - flat) / blend));
  const k = t * t * (3 - 2 * t);
  return road + (hills - road) * k;
}

/** Largeur (m) du raccord entre le talus de la route et le relief du monde. */
const BLEND: Record<WorldId, number> = { vallon: 260, ville: 80, cote: 140, montagne: 420 };

/** Relief d'un monde, loin de la route. */
export function worldHills(track: Track, x: number, z: number): number {
  const b = track.base;
  switch (track.world) {
    case 'ville':
    {
      // La ville est presque plate (quelques mètres d'ondulation) ; à l'est, les quais tombent dans le port
      const land = b - 0.6 + 3 * noise2(x / 420, z / 420);
      const k = Math.min(1, Math.max(0, (track.coast(x, z) - 0.04) / 0.05));
      return land + (track.seaLevel - 5 - land) * k;
    }
    case 'cote': {
      // Plateau et collines côté terre, falaises, puis le fond de la mer
      const c = track.coast(x, z);
      const land = b + 18 + 55 * noise2(x / 700 + 2, z / 700) + 20 * noise2(x / 180, z / 180 + 4);
      const k = Math.min(1, Math.max(0, (c + 0.05) / 0.3));
      return land + (track.seaLevel - 18 - land) * k * k * (3 - 2 * k);
    }
    case 'montagne': {
      // Crêtes (bruit « en arêtes ») de plus en plus hautes en s'éloignant de la vallée
      const ridge = (u: number, v: number) => 1 - Math.abs(2 * noise2(u, v) - 1);
      // Une large vallée autour de la route, des sommets au loin (jusqu'à ~1 200 m au-dessus de la vallée)
      const far = Math.min(1, Math.max(0, (Math.hypot(x - track.cx, z - track.cz) - track.radius * 0.6) / 1400));
      return b - 10 + (40 + 1150 * far * far) * ridge(x / 950 + 5, z / 950 - 2) ** 1.4 + (30 + 120 * far) * noise2(x / 260, z / 260) + 25 * noise2(x / 90, z / 90);
    }
    default:
      return 110 + 70 * noise2(x / 900, z / 900) + 25 * noise2(x / 260 + 7, z / 260 - 3);
  }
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
