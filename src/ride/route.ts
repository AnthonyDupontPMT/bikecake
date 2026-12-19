// Parcours 2D : un profil d'altitude en fonction de la distance, parcouru en boucle.

export interface Route {
  id: string;
  name: string;
  /** Points [distance (m), altitude (m)], distances croissantes, le premier à 0. */
  points: [number, number][];
}

/** Boucle d'origine BikeCake : 10 km, une vraie bosse, une descente, des faux plats. */
export const FRAISIER_LOOP: Route = {
  id: 'fraisier',
  name: 'Boucle du Fraisier',
  points: [
    [0, 120], [800, 121], [1500, 126], [2100, 138], [2600, 160], [3000, 181],
    [3300, 193], [3600, 196], [4200, 188], [5000, 162], [5800, 140], [6400, 133],
    [7000, 136], [7600, 144], [8100, 141], [8800, 128], [9400, 122], [10000, 120],
  ],
};

export const ROUTES: Route[] = [FRAISIER_LOOP];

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
