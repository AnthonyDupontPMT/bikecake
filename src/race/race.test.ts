import { describe, expect, it } from 'vitest';
import { categoryFor, categoryFromFtp } from './categories';
import { makeBots, stepBots } from './bots';
import { nextScheduledStart, results, standings, type Entrant } from './race';
import { FRAISIER_LOOP, PRALINE_FLAT } from '../ride/route';

describe('Catégories', () => {
  it('par W/kg', () => {
    expect(categoryFor(4.3).id).toBe('A');
    expect(categoryFor(3.5).id).toBe('B');
    expect(categoryFor(2.6).id).toBe('C');
    expect(categoryFor(1.9).id).toBe('D');
    expect(categoryFromFtp(250, 75).id).toBe('B');
  });
});

describe('Cyclistes virtuels', () => {
  it('le plus fort arrive premier, dans un temps réaliste', () => {
    const bots = makeBots(6, 3, 7);
    expect(new Set(bots.map((b) => b.name)).size).toBe(6);
    const finish = 10_000;
    let now = 0;
    for (let t = 0; t < 3600 && bots.some((b) => b.finishedAt === undefined); t += 0.5) {
      now += 500;
      stepBots(bots, FRAISIER_LOOP, 0.5, now, finish, [], t);
    }
    const order = [...bots].sort((a, b) => a.finishedAt! - b.finishedAt!);
    expect(order.every((b) => b.finishedAt !== undefined)).toBe(true);
    // 10 km vallonnés à ~3 W/kg : entre 15 et 25 min
    const tWin = order[0].finishedAt! / 60_000;
    expect(tWin).toBeGreaterThan(14);
    expect(tWin).toBeLessThan(25);
    // Le plus fort en W/kg est sur le podium, le plus faible n'est pas premier
    const strongest = [...bots].sort((a, b) => b.wkg - a.wkg)[0];
    expect(order.slice(0, 3)).toContain(strongest);
    expect(order[0]).not.toBe([...bots].sort((a, b) => a.wkg - b.wkg)[0]);
  });

  it('un plus faible tient la roue d’un plus fort grâce à l’aspiration, pas sans', () => {
    const run = (drafting: boolean) => {
      const [fort, faible] = makeBots(2, 3, 3);
      fort.wkg = 3.2; faible.wkg = 2.9; fort.massKg = faible.massKg = 70; fort.climbBonus = faible.climbBonus = 0;
      fort.d = 5; fort.v = faible.v = 10;
      let now = 0;
      for (let t = 0; t < 300; t += 0.5) {
        now += 500;
        if (drafting) stepBots([fort, faible], PRALINE_FLAT, 0.5, now, 1e9, [], t);
        else { stepBots([fort], PRALINE_FLAT, 0.5, now, 1e9, [], t); stepBots([faible], PRALINE_FLAT, 0.5, now, 1e9, [], t); }
      }
      return fort.d - faible.d;
    };
    expect(run(true)).toBeLessThan(15);
    expect(run(false)).toBeGreaterThan(100);
  });
});

describe('Classement', () => {
  const e = (id: string, d: number, v: number, finishedAt?: number): Entrant => ({ id, name: id, color: '#fff', d, v, finishedAt });
  it('arrivés par temps, puis les autres par distance, avec écarts', () => {
    const s = standings([e('a', 900, 10), e('b', 1000, 10, 60_000), e('c', 950, 10)], 0);
    expect(s.map((x) => x.id)).toEqual(['b', 'c', 'a']);
    expect(s[0].timeS).toBe(60);
    const r = results([e('a', 1000, 10, 70_000), e('b', 1000, 10, 60_000), e('c', 500, 10)], 0);
    expect(r.map((x) => [x.position, x.id, x.timeS])).toEqual([[1, 'b', 60], [2, 'a', 70]]);
  });
  it('écart en direct estimé en secondes', () => {
    const s = standings([e('a', 1000, 10), e('b', 950, 10)], 0);
    expect(s[1].gapS).toBeCloseTo(5, 5);
  });
});

describe('Courses programmées', () => {
  it('toutes les 30 min, à h:00 et h:30', () => {
    const t = Date.UTC(2026, 11, 20, 20, 12, 0);
    expect(new Date(nextScheduledStart(t)).toISOString()).toBe('2026-12-20T20:30:00.000Z');
    expect(new Date(nextScheduledStart(Date.UTC(2026, 11, 20, 20, 29, 58))).toISOString()).toBe('2026-12-20T21:00:00.000Z');
  });
});
