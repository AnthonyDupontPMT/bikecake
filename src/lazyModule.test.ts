import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { importWithRetry, reloadForModule, rememberScreen, resumeScreen, setReloadBlocker } from './lazyModule';

const store = new Map<string, string>();
const reload = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  store.clear();
  reload.mockReset();
  setReloadBlocker(() => false);
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  vi.stubGlobal('location', { reload });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('chargement du module 3D', () => {
  it('réussit à la deuxième tentative sans recharger la page', async () => {
    const load = vi.fn().mockRejectedValueOnce(new TypeError('Importing a module script failed.')).mockResolvedValueOnce({ ok: 1 });
    const p = importWithRetry(load);
    await vi.runAllTimersAsync();
    await expect(p).resolves.toEqual({ ok: 1 });
    expect(load).toHaveBeenCalledTimes(2);
    expect(reload).not.toHaveBeenCalled();
  });

  it('après 3 échecs, recharge la page une seule fois par minute', async () => {
    const load = vi.fn().mockRejectedValue(new TypeError('Importing a module script failed.'));
    void importWithRetry(load);
    await vi.runAllTimersAsync();
    expect(load).toHaveBeenCalledTimes(3);
    expect(reload).toHaveBeenCalledTimes(1);
    const second = importWithRetry(load);
    const done = expect(second).rejects.toThrow('Importing');
    await vi.runAllTimersAsync();
    await done;
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ne recharge jamais pendant une sortie (trainer branché)', async () => {
    setReloadBlocker(() => true);
    expect(reloadForModule()).toBe(false);
    const p = importWithRetry(vi.fn().mockRejectedValue(new Error('Load failed')));
    const done = expect(p).rejects.toThrow('Load failed');
    await vi.runAllTimersAsync();
    await done;
    expect(reload).not.toHaveBeenCalled();
  });

  it('après le rechargement automatique, on revient sur le même écran (et seulement dans ce cas)', () => {
    rememberScreen('ride');
    expect(resumeScreen()).toBeNull();
    expect(reloadForModule()).toBe(true);
    expect(resumeScreen()).toBe('ride');
    rememberScreen('n’importe quoi');
    expect(resumeScreen()).toBeNull();
  });
});
