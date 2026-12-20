import { describe, expect, it } from 'vitest';
import { CAMERA_VIEWS, cameraShot, cinemaShot, CINEMA_SHOT_S, isCameraView, nextView, type RoadAt } from './cameras';

// Route droite vers +x, en montée de 5 %
const road: RoadAt = (d) => ({ x: d, y: 100 + d * 0.05, z: 0, heading: 0 });
const flat = () => 0;
const dist = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('vues de caméra', () => {
  it('le bouton fait le tour des six vues', () => {
    let v = CAMERA_VIEWS[0].id;
    const seen = new Set([v]);
    for (let i = 0; i < 5; i++) seen.add((v = nextView(v)));
    expect(seen.size).toBe(6);
    expect(nextView(v)).toBe(CAMERA_VIEWS[0].id);
    expect(isCameraView('pov')).toBe(true);
    expect(isCameraView('drone')).toBe(false);
  });

  it('chaque vue regarde le cycliste ou devant lui, à une distance raisonnable', () => {
    const rider = { x: 500, y: 125.45, z: 0 };
    const chase = cameraShot('chase', 500, road, flat);
    expect(chase.pos.x).toBeLessThan(rider.x); // derrière
    expect(chase.look.x).toBeGreaterThan(rider.x); // regarde devant
    const side = cameraShot('side', 500, road, flat);
    expect(Math.abs(side.pos.z)).toBeGreaterThan(3); // à côté de la route
    expect(dist(side.look, rider)).toBeLessThan(1.5);
    const front = cameraShot('front', 500, road, flat);
    expect(front.pos.x).toBeGreaterThan(rider.x); // devant, tourné vers lui
    expect(front.look.x).toBeLessThan(front.pos.x);
    const pov = cameraShot('pov', 500, road, flat);
    expect(dist(pov.pos, rider)).toBeLessThan(2); // à hauteur des yeux
    expect(pov.near).toBeLessThan(0.1);
    const aerial = cameraShot('aerial', 500, road, flat);
    expect(aerial.pos.y - rider.y).toBeGreaterThan(20);
  });

  it('la caméra ne passe jamais sous le sol', () => {
    const hill = () => 400;
    for (const v of ['chase', 'side', 'front', 'aerial'] as const) expect(cameraShot(v, 500, road, hill).pos.y).toBeGreaterThan(400);
  });

  it('le mode Cinéma enchaîne les plans', () => {
    expect(cinemaShot(0)).toBe('chase');
    expect(cinemaShot(CINEMA_SHOT_S + 0.1)).toBe('side');
    expect(cinemaShot(CINEMA_SHOT_S * 4 + 0.1)).toBe('chase');
  });
});
