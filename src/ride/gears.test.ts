import { describe, expect, it } from 'vitest';
import { effectiveGrade, NEUTRAL_GEAR, shiftFromKey } from './gears';

describe('Vitesses virtuelles', () => {
  it('la vitesse neutre garde la pente de la route', () => {
    expect(effectiveGrade(0, NEUTRAL_GEAR)).toBe(0);
    expect(effectiveGrade(4.5, NEUTRAL_GEAR)).toBe(4.5);
  });
  it('chaque vitesse ajoute 1 point de pente', () => {
    expect(effectiveGrade(0, 15)).toBe(3);
    expect(effectiveGrade(2, 9)).toBe(-1);
  });
  it('reste dans −10 % … +20 %', () => {
    expect(effectiveGrade(18, 24)).toBe(20);
    expect(effectiveGrade(-8, 1)).toBe(-10);
  });
  it('reconnaît les touches de changement de vitesse', () => {
    expect(shiftFromKey('+')).toBe(1);
    expect(shiftFromKey('=')).toBe(1);
    expect(shiftFromKey('-')).toBe(-1);
    expect(shiftFromKey('PageDown')).toBe(-1);
    expect(shiftFromKey('a')).toBe(0);
  });
});
