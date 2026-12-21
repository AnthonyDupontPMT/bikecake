import { describe, expect, it } from 'vitest';
import { channelFor, parseSensorIn, route } from './sensorCore';

describe('capteur téléphone', () => {
  it('canal : compte, sinon code valable', () => {
    expect(channelFor({ accountId: 'abc123def' })).toBe('a:abc123def');
    expect(channelFor({ code: 'K7P2QX' })).toBe('c:K7P2QX');
    expect(channelFor({ code: 'k7p2qx' })).toBeNull();
    expect(channelFor({ code: 'K7P2Q' })).toBeNull();
    expect(channelFor({ code: 'K7P2QO' })).toBeNull(); // pas de O (confusion avec 0)
    expect(channelFor({})).toBeNull();
  });
  it('messages : cadence bornée, le reste refusé', () => {
    expect(parseSensorIn('{"t":"c","rpm":87.6,"q":0.913}')).toEqual({ t: 'c', rpm: 88, q: 0.91 });
    expect(parseSensorIn('{"t":"c","rpm":900}')).toEqual({ t: 'c', rpm: 200, q: 0 });
    expect(parseSensorIn('{"t":"c","rpm":"x"}')).toBeNull();
    expect(parseSensorIn('{"t":"hack"}')).toBeNull();
    expect(parseSensorIn('pas du json')).toBeNull();
    expect(parseSensorIn('{"t":"ping"}')).toEqual({ t: 'ping' });
    expect(parseSensorIn('x'.repeat(500))).toBeNull();
  });
  it('seul un capteur publie la cadence, vers les écrans', () => {
    expect(route({ t: 'c', rpm: 90, q: 0.8 }, 'sensor', 5)).toEqual({ toDisplays: { t: 'c', rpm: 90, q: 0.8, at: 5 } });
    expect(route({ t: 'c', rpm: 90, q: 0.8 }, 'display', 5)).toEqual({});
    expect(route({ t: 'ping' }, 'display', 5)).toEqual({ reply: { t: 'pong' } });
  });
});
