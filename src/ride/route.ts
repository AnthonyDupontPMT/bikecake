// Parcours 2D : un profil d'altitude en fonction de la distance, parcouru en boucle.

export interface Segment {
  id: string;
  name: string;
  startM: number;
  endM: number;
}

export interface Route {
  id: string;
  name: string;
  /** Points [distance (m), altitude (m)], distances croissantes, le premier à 0. */
  points: [number, number][];
  /** Boucle (par défaut) ; sinon aller simple, qu'on recommence au départ une fois fini. */
  loop?: boolean;
  /** Tracé réel au sol [x, z] en mètres (routes GPX) ; sinon une forme générée. */
  shape?: [number, number][];
  /** Origine géographique du tracé (routes GPX) : sert à télécharger le relief réel alentour. */
  geo?: { lat0: number; lon0: number };
  segments?: Segment[];
  description?: string;
  source?: 'builtin' | 'gpx';
}

/** Boucle d'origine BikeCake : 10 km, une vraie bosse, une descente, des faux plats. */
export const FRAISIER_LOOP: Route = {
  id: 'fraisier',
  name: 'Boucle des Collines',
  source: 'builtin',
  description: 'La boucle maison : une vraie bosse, une descente, des faux plats.',
  segments: [{ id: 'fraisier-montee', name: 'Montée des Collines', startM: 1500, endM: 3600 }],
  points: [
    [0, 120], [800, 121], [1500, 126], [2100, 138], [2600, 160], [3000, 181],
    [3300, 193], [3600, 196], [4200, 188], [5000, 162], [5800, 140], [6400, 133],
    [7000, 136], [7600, 144], [8100, 141], [8800, 128], [9400, 122], [10000, 120],
  ],
};

/** Le grimpeur : 3,5 km à 5–6 %, puis une longue descente. */
export const MACARON_CLIMB: Route = {
  id: 'macaron',
  name: 'Col du Belvédère',
  source: 'builtin',
  description: 'Pour les grimpeurs : 3,5 km à 5–6 %, puis une longue descente.',
  segments: [{ id: 'macaron-col', name: 'Ascension du Belvédère', startM: 1000, endM: 4500 }],
  points: [
    [0, 200], [500, 202], [1000, 214], [2000, 268], [3000, 328], [4000, 384], [4500, 392],
    [5500, 332], [6500, 262], [7300, 218], [8000, 200],
  ],
};

/** Le rouleur : 15 km de faux plats. */
export const PRALINE_FLAT: Route = {
  id: 'praline',
  name: 'Le Grand Plat',
  source: 'builtin',
  description: 'Pour rouler vite : 15 km de faux plats, un sprint à la fin.',
  segments: [{ id: 'praline-sprint', name: 'Sprint du Grand Plat', startM: 14_000, endM: 14_800 }],
  points: [
    [0, 50], [2500, 56], [5000, 52], [7500, 61], [10_000, 55], [12_500, 58], [15_000, 50],
  ],
};

export const ROUTES: Route[] = [FRAISIER_LOOP, MACARON_CLIMB, PRALINE_FLAT];

export const routeLength = (r: Route) => r.points[r.points.length - 1][0];

/** Position dans la boucle (m), pour une distance parcourue totale. */
export const positionOnLoop = (r: Route, distanceM: number) => {
  const len = routeLength(r);
  return ((distanceM % len) + len) % len;
};

export function lapsDone(r: Route, distanceM: number): number {
  return Math.floor(distanceM / routeLength(r));
}

function segmentAt(r: Route, pos: number): number {
  let i = 0;
  while (i < r.points.length - 2 && r.points[i + 1][0] <= pos) i++;
  return i;
}

/** Pente (%) à une distance parcourue. */
export function gradeAt(r: Route, distanceM: number): number {
  const pos = positionOnLoop(r, distanceM);
  const i = segmentAt(r, pos);
  const [d0, e0] = r.points[i];
  const [d1, e1] = r.points[i + 1];
  return ((e1 - e0) / (d1 - d0)) * 100;
}

/** Altitude (m) à une distance parcourue. */
export function elevationAt(r: Route, distanceM: number): number {
  const pos = positionOnLoop(r, distanceM);
  const i = segmentAt(r, pos);
  const [d0, e0] = r.points[i];
  const [d1, e1] = r.points[i + 1];
  return e0 + ((e1 - e0) * (pos - d0)) / (d1 - d0);
}

/** Dénivelé positif d'un tour (m). */
export function climbPerLap(r: Route): number {
  let up = 0;
  for (let i = 1; i < r.points.length; i++) up += Math.max(0, r.points[i][1] - r.points[i - 1][1]);
  return up;
}
