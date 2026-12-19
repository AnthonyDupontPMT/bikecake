import { describe, expect, it } from 'vitest';
import { SegmentTracker } from './segments';
import type { Route } from './route';

const route: Route = {
  id: 'r', name: 'R',
  points: [[0, 0], [1000, 10], [2000, 0]],
  segments: [{ id: 's', name: 'Bosse', startM: 200, endM: 800 }],
};

function ride(tr: SegmentTracker, from: number, to: number, speed: number, t0 = 0, active = true) {
  const out = [];
  let t = t0;
  for (let d = from; d <= to; d += speed / 4) {
    const r = tr.update(d, t, active);
    if (r) out.push(r);
    t += 250;
  }
  return out;
}

describe('Segments', () => {
  it('chronomètre le segment, au dixième, et enregistre le premier record', () => {
    const tr = new SegmentTracker(route, {}, false);
    const res = ride(tr, 0, 1000, 10); // 10 m/s : 600 m en 60 s
    expect(res).toHaveLength(1);
    expect(res[0].timeS).toBeCloseTo(60, 0);
    expect(res[0].isPb).toBe(true);
    expect(tr.pbFor(route.segments![0])).toBeCloseTo(60, 0);
  });

  it('bat son record au tour suivant (boucle), pas quand on est plus lent', () => {
    const tr = new SegmentTracker(route, {}, false);
    ride(tr, 0, 1000, 10);
    const faster = ride(tr, 1000, 3000, 12, 1_000_000);
    expect(faster).toHaveLength(1);
    expect(faster[0].isPb).toBe(true);
    expect(faster[0].previousPbS).toBeCloseTo(60, 0);
    const slower = ride(tr, 3000, 5000, 6, 2_000_000);
    expect(slower[0].isPb).toBe(false);
  });

  it('montre le segment en cours', () => {
    const tr = new SegmentTracker(route, { 'r:s': { timeS: 55, at: 0 } }, false);
    ride(tr, 0, 500, 10);
    const live = tr.live(30_000)!;
    expect(live.segment.name).toBe('Bosse');
    expect(live.remainingM).toBeCloseTo(300, -1);
    expect(live.pbS).toBe(55);
  });

  it('annule si la sortie est en pause ou en cas de téléportation', () => {
    const tr = new SegmentTracker(route, {}, false);
    ride(tr, 0, 500, 10);
    tr.update(500, 99_000, false);
    expect(tr.live(100_000)).toBeNull();
    expect(ride(tr, 500, 1000, 10, 100_000)).toHaveLength(0);
    const tr2 = new SegmentTracker(route, {}, false);
    ride(tr2, 0, 300, 10);
    expect(tr2.update(900, 40_000, true)).toBeNull(); // saut de 600 m
    expect(tr2.live(40_000)).toBeNull();
  });
});
