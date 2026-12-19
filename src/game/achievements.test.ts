import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, levelFor } from './achievements';

describe('Niveaux', () => {
  it('commence à « Pâte crue »', () => {
    expect(levelFor(0)).toMatchObject({ index: 1, name: 'Pâte crue', progress: 0, toNext: 100 });
  });
  it('passe les paliers', () => {
    expect(levelFor(260)).toMatchObject({ index: 3, name: 'Biscuit roulé', toNext: 240 });
    expect(levelFor(99999)).toMatchObject({ name: 'Pièce montée', progress: 1, toNext: 0 });
  });
  it('a des identifiants de quête uniques', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });
});
