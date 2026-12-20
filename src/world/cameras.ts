// Vues de caméra autour du cycliste. Pur calcul (sans WebGL) : testable.

export type CameraView = 'chase' | 'side' | 'front' | 'pov' | 'aerial' | 'cinema';

export const CAMERA_VIEWS: { id: CameraView; label: string }[] = [
  { id: 'chase', label: 'Poursuite' },
  { id: 'side', label: 'De côté' },
  { id: 'front', label: 'De face' },
  { id: 'pov', label: 'Première personne' },
  { id: 'aerial', label: 'Vue du ciel' },
  { id: 'cinema', label: 'Cinéma' },
];

export function nextView(v: CameraView): CameraView {
  const i = CAMERA_VIEWS.findIndex((x) => x.id === v);
  return CAMERA_VIEWS[(i + 1) % CAMERA_VIEWS.length].id;
}

export function isCameraView(v: unknown): v is CameraView {
  return CAMERA_VIEWS.some((x) => x.id === v);
}

/** Le mode Cinéma enchaîne ces plans, CINEMA_SHOT_S secondes chacun. */
export const CINEMA_SHOTS: Exclude<CameraView, 'cinema' | 'pov'>[] = ['chase', 'side', 'front', 'aerial'];
export const CINEMA_SHOT_S = 7;

export function cinemaShot(elapsedS: number): Exclude<CameraView, 'cinema' | 'pov'> {
  return CINEMA_SHOTS[Math.floor(Math.max(0, elapsedS) / CINEMA_SHOT_S) % CINEMA_SHOTS.length];
}

export interface P3 {
  x: number;
  y: number;
  z: number;
}

/** Point de la route à une distance : position et direction (rad, 0 = +x). */
export type RoadAt = (d: number) => P3 & { heading: number };

export interface Shot {
  pos: P3;
  look: P3;
  /** Champ de vision vertical (degrés). */
  fov: number;
  /** Plan proche (m) : très court en première personne pour voir le cintre. */
  near: number;
  /** Raideur du suivi (1/s) : plus haut = caméra plus « attachée ». */
  stiffness: number;
}

/**
 * Plan de caméra pour une vue, le cycliste étant à la distance d de la route.
 * La caméra reste toujours au-dessus du sol (ground(x, z)).
 */
export function cameraShot(view: Exclude<CameraView, 'cinema'>, d: number, road: RoadAt, ground: (x: number, z: number) => number, lift = 0.45): Shot {
  const p = road(d);
  const nx = -Math.sin(p.heading);
  const nz = Math.cos(p.heading);
  const rider = { x: p.x, y: p.y + lift, z: p.z };
  const above = (q: P3, h: number): P3 => ({ x: q.x, y: Math.max(q.y + h, ground(q.x, q.z) + 0.8), z: q.z });
  switch (view) {
    case 'chase': {
      const back = road(d - 6);
      const look = road(d + 10);
      return { pos: above({ x: back.x, y: back.y + lift, z: back.z }, 2.2), look: { x: look.x, y: look.y + lift + 0.8, z: look.z }, fov: 60, near: 0.3, stiffness: 4 };
    }
    case 'side': {
      const q = road(d - 0.6);
      // côté droit (transmission), en léger recul et un peu plus bas que la tête : le pédalage se voit bien
      return { pos: above({ x: q.x + nx * 4.2, y: q.y + lift, z: q.z + nz * 4.2 }, 1.05), look: { x: rider.x, y: rider.y + 0.75, z: rider.z }, fov: 50, near: 0.2, stiffness: 9 };
    }
    case 'front': {
      const q = road(d + 5.5);
      return { pos: above({ x: q.x + nx * 1.2, y: q.y + lift, z: q.z + nz * 1.2 }, 1.35), look: { x: rider.x, y: rider.y + 0.95, z: rider.z }, fov: 52, near: 0.2, stiffness: 9 };
    }
    case 'pov': {
      // dans les yeux, regard un peu plongeant : on voit le cintre, les mains et la route
      const ahead = road(d + 0.36);
      const look = road(d + 16);
      return { pos: { x: ahead.x, y: ahead.y + lift + 1.48, z: ahead.z }, look: { x: look.x, y: look.y + lift - 0.4, z: look.z }, fov: 75, near: 0.05, stiffness: 30 };
    }
    case 'aerial': {
      const back = road(d - 22);
      return { pos: above({ x: back.x - nx * 9, y: back.y, z: back.z - nz * 9 }, 22), look: { x: rider.x, y: rider.y, z: rider.z }, fov: 55, near: 0.5, stiffness: 2.5 };
    }
  }
}
