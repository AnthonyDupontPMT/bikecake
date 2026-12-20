import { describe, expect, it } from 'vitest';
import { apply, collect, merge, sameData } from './sync';

const mem = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe('compte : synchronisation', () => {
  it('ne garde que les données de progression (pas les jetons Strava, ni les sorties détaillées)', () => {
    const s = mem({ 'bikecake.ftp.v1': '250', 'bikecake.strava.v1': '{"access_token":"secret"}', 'bikecake.rides.v1': '[…]', 'bikecake.quality.v1': 'low' });
    expect(collect(s)).toEqual({ 'bikecake.ftp.v1': '250' });
  });

  it('fusion : rien n’est perdu entre deux appareils', () => {
    const account = {
      'bikecake.game.v1': JSON.stringify({ unlocked: { 'first-ride': 100, podium: 300 }, workKj: 900, rideS: 7000 }),
      'bikecake.pbs.v1': JSON.stringify({ 'a:s1': { timeS: 300, at: 1 }, 'a:s2': { timeS: 500, at: 1 } }),
      'bikecake.races.v1': JSON.stringify([{ id: 'r1', startAt: 10 }]),
      'bikecake.profile.v1': JSON.stringify({ id: 'cAAA', name: 'Anthony', color: '#ff5d8f' }),
      'bikecake.ftp.v1': '250',
    };
    const local = {
      'bikecake.game.v1': JSON.stringify({ unlocked: { 'first-ride': 50, click: 80 }, workKj: 400, rideS: 9000 }),
      'bikecake.pbs.v1': JSON.stringify({ 'a:s1': { timeS: 280, at: 2 } }),
      'bikecake.races.v1': JSON.stringify([{ id: 'r2', startAt: 20 }, { id: 'r1', startAt: 10 }]),
      'bikecake.profile.v1': JSON.stringify({ id: 'cBBB', name: 'Cycliste', color: '#4fd1a5' }),
      'bikecake.ftp.v1': '200',
    };
    const out = merge(account, local);
    expect(JSON.parse(out['bikecake.game.v1'])).toEqual({ unlocked: { 'first-ride': 50, podium: 300, click: 80 }, workKj: 900, rideS: 9000 });
    expect(JSON.parse(out['bikecake.pbs.v1'])).toEqual({ 'a:s1': { timeS: 280, at: 2 }, 'a:s2': { timeS: 500, at: 1 } });
    expect(JSON.parse(out['bikecake.races.v1']).map((r: { id: string }) => r.id)).toEqual(['r2', 'r1']);
    // le profil du compte l'emporte (même identité en ligne sur tous les appareils)
    expect(JSON.parse(out['bikecake.profile.v1']).id).toBe('cAAA');
    expect(out['bikecake.ftp.v1']).toBe('250');
  });

  it('compte neuf : on y met la progression de l’appareil', () => {
    const local = { 'bikecake.ftp.v1': '230' };
    expect(merge(null, local)).toEqual(local);
  });

  it('apply écrit seulement les clés synchronisées ; sameData compare', () => {
    const s = mem();
    apply({ 'bikecake.ftp.v1': '240', 'bikecake.strava.v1': 'x' } as never, s);
    expect([...s.m.keys()]).toEqual(['bikecake.ftp.v1']);
    expect(sameData({ 'bikecake.ftp.v1': '1' }, { 'bikecake.ftp.v1': '1' })).toBe(true);
    expect(sameData({ 'bikecake.ftp.v1': '1' }, { 'bikecake.ftp.v1': '2' })).toBe(false);
  });
});
