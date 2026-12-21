import { describe, expect, it } from 'vitest';
import { pick } from './keyNav';

const box = (left: number, top: number, w = 100, h = 40) => ({ left, top, right: left + w, bottom: top + h });

describe('navigation aux flèches', () => {
  // grille 2 × 2 : A B / C D, plus E loin en bas à droite
  const A = box(0, 0), B = box(200, 0), C = box(0, 100), D = box(200, 100), E = box(600, 400);
  const all = [B, C, D, E];
  it('va au voisin dans la direction', () => {
    expect(pick(A, 'right', all)).toBe(0); // B
    expect(pick(A, 'down', all)).toBe(1); // C
    expect(pick(D, 'up', [A, B, C])).toBe(1); // B
    expect(pick(D, 'left', [A, B, C])).toBe(2); // C
  });
  it('rien dans la direction : -1', () => {
    expect(pick(A, 'left', all)).toBe(-1);
    expect(pick(A, 'up', all)).toBe(-1);
  });
  it('préfère ce qui est aligné à ce qui est en diagonale', () => {
    expect(pick(A, 'down', [box(150, 60), box(0, 140)])).toBe(1);
  });
});
