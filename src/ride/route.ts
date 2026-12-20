// Parcours 2D : un profil d'altitude en fonction de la distance, parcouru en boucle.

export interface Segment {
  id: string;
  name: string;
  startM: number;
  endM: number;
}

/** Les mondes de BikeCake : chacun a son décor, sa lumière, son relief. */
export type WorldId = 'vallon' | 'ville' | 'cote' | 'montagne';

export const WORLDS: { id: WorldId; name: string; desc: string }[] = [
  { id: 'vallon', name: 'Le Vallon', desc: 'Prairies, bosquets et collines douces.' },
  { id: 'ville', name: 'Port-Lumière', desc: 'Une ville au bord de l’eau : quais, ponts, immeubles et lampadaires.' },
  { id: 'cote', name: 'Côte Sauvage', desc: 'Falaises, plages et palmiers face à la mer.' },
  { id: 'montagne', name: 'Hauts-Sommets', desc: 'Forêts de sapins, rochers et sommets enneigés.' },
];

export const worldOf = (r: Route): WorldId => r.world ?? 'vallon';

export interface Route {
  id: string;
  name: string;
  /** Monde (décor) de la route ; les routes GPX gardent leur vrai relief, dans le décor du Vallon. */
  world?: WorldId;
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
  world: 'vallon',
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
  world: 'montagne',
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
  world: 'vallon',
  source: 'builtin',
  description: 'Pour rouler vite : 15 km de faux plats, un sprint à la fin.',
  segments: [{ id: 'praline-sprint', name: 'Sprint du Grand Plat', startM: 14_000, endM: 14_800 }],
  points: [
    [0, 50], [2500, 56], [5000, 52], [7500, 61], [10_000, 55], [12_500, 58], [15_000, 50],
  ],
};

/** Port-Lumière : le long des quais, deux ponts à franchir. */
export const QUAIS_LOOP: Route = {
  id: 'quais',
  name: 'Les Quais',
  world: 'ville',
  source: 'builtin',
  description: 'Le tour de Port-Lumière par les quais : rapide, avec deux ponts à franchir.',
  segments: [{ id: 'quais-pont', name: 'Pont des Arts-Neufs', startM: 1800, endM: 2600 }],
  points: [
    [0, 20], [1500, 21], [1800, 22], [2150, 31], [2300, 32], [2600, 22], [4200, 21], [5200, 24],
    [6400, 21], [6900, 22], [7250, 33], [7400, 34], [7750, 22], [9000, 20],
  ],
};

/** Port-Lumière : la grande avenue, puis la colline du Belvédère urbain. */
export const AVENUE_LOOP: Route = {
  id: 'avenues',
  name: 'Grandes Avenues',
  world: 'ville',
  source: 'builtin',
  description: 'Les avenues du centre, puis une courte côte jusqu’au parc de la Colline.',
  segments: [{ id: 'avenues-colline', name: 'Côte du Parc', startM: 3800, endM: 4700 }],
  points: [[0, 24], [1500, 26], [3000, 30], [3800, 34], [4300, 52], [4700, 61], [5400, 50], [6500, 36], [7500, 28], [8500, 24]],
};

/** Côte Sauvage : la route des falaises. */
export const CORNICHE_LOOP: Route = {
  id: 'corniche',
  name: 'La Corniche',
  world: 'cote',
  source: 'builtin',
  description: 'Au-dessus de la mer, de cap en cap : des bosses courtes, et la descente vers la plage.',
  segments: [{ id: 'corniche-cap', name: 'Montée du Cap Rouge', startM: 2600, endM: 4100 }],
  points: [
    [0, 8], [1500, 12], [2600, 22], [3300, 44], [4100, 76], [5000, 48], [6500, 18], [8000, 28],
    [9000, 50], [9800, 60], [11000, 36], [12500, 14], [14000, 8],
  ],
};

/** Côte Sauvage : le long des plages, tout plat. */
export const PLAGES_LOOP: Route = {
  id: 'plages',
  name: 'Route des Plages',
  world: 'cote',
  source: 'builtin',
  description: 'Le long des plages et des pins parasols : plat, idéal pour une séance.',
  segments: [{ id: 'plages-sprint', name: 'Sprint du Phare', startM: 6000, endM: 6600 }],
  points: [[0, 6], [2000, 8], [4000, 7], [5500, 10], [7000, 6]],
};

/** Hauts-Sommets : le grand col, jusqu'au glacier. */
export const GLACIER_CLIMB: Route = {
  id: 'glacier',
  name: 'Route du Glacier',
  world: 'montagne',
  source: 'builtin',
  description: 'Le grand col : 8 km à 6–7 % entre les sapins, jusqu’au pied du glacier.',
  segments: [{ id: 'glacier-col', name: 'Col du Glacier', startM: 1500, endM: 8500 }],
  points: [
    [0, 900], [1500, 912], [3000, 1000], [4500, 1095], [6000, 1192], [7500, 1290], [8500, 1350],
    [9200, 1345], [11000, 1230], [13000, 1080], [14800, 960], [16000, 900],
  ],
};

export const ROUTES: Route[] = [FRAISIER_LOOP, PRALINE_FLAT, QUAIS_LOOP, AVENUE_LOOP, CORNICHE_LOOP, PLAGES_LOOP, MACARON_CLIMB, GLACIER_CLIMB];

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
