import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, cleanLook, modelKey } from './look';

describe('apparence (Garage)', () => {
  it('une ancienne apparence (couleurs seulement) reçoit les modèles par défaut', () => {
    const l = cleanLook({ frame: '#ff5d8f', helmet: '#1d2027', skin: '#553424' });
    expect(l).toEqual({ ...DEFAULT_LOOK, frame: '#ff5d8f', helmet: '#1d2027', skin: '#553424' });
  });
  it('les valeurs inconnues sont remplacées par défaut', () => {
    const l = cleanLook({ bike: 'tandem' as never, wheels: 'disc', glasses: 'oui' as never, shorts: '#000' });
    expect(l.bike).toBe('route');
    expect(l.wheels).toBe('disc');
    expect(l.glasses).toBe(true);
    expect(l.shorts).toBe(DEFAULT_LOOK.shorts);
  });
  it('seuls les modèles changent la clé de reconstruction (pas les couleurs)', () => {
    expect(modelKey({ ...DEFAULT_LOOK })).toBe(modelKey({ ...DEFAULT_LOOK, frame: '#000' } as never));
    expect(modelKey({ ...DEFAULT_LOOK, bike: 'aero' })).not.toBe(modelKey(DEFAULT_LOOK));
  });
});
