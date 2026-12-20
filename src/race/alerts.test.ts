import { describe, expect, it } from 'vitest';
import { newAlertState, raceAlert } from './alerts';

describe('annonces de fin de course', () => {
  it('annonce dernier tour, dernier km, 500 m et 200 m, une fois chacun', () => {
    const st = newAlertState();
    const said: string[] = [];
    for (let d = 0; d <= 9000; d += 50) {
      const a = raceAlert(st, 'r1', 3, 9000, 3000, d);
      if (a) said.push(a);
    }
    expect(said).toEqual(['Dernier tour !', 'Dernier kilomètre', 'Plus que 500 m', '200 m · sprint !']);
  });

  it('pas d’annonce en retard pour les seuils déjà passés au départ', () => {
    const st = newAlertState();
    expect(raceAlert(st, 'r2', 1, 800, 5000, 0)).toBeNull();
    expect(raceAlert(st, 'r2', 1, 800, 5000, 350)).toBe('Plus que 500 m');
    expect(raceAlert(st, 'r2', 1, 800, 5000, 650)).toBe('200 m · sprint !');
  });

  it('un grand saut n’annonce que le seuil le plus proche', () => {
    const st = newAlertState();
    raceAlert(st, 'r3', 1, 5000, 5000, 0);
    expect(raceAlert(st, 'r3', 1, 5000, 5000, 4750)).toBe('Plus que 500 m');
    expect(raceAlert(st, 'r3', 1, 5000, 5000, 4810)).toBe('200 m · sprint !');
  });
});
