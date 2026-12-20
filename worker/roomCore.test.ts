import { describe, expect, it } from 'vitest';
import { MAX_RIDERS, handle, parseIncoming, type Rider } from './roomCore';

const hello = (id: string, routeId = 'fraisier', name = 'Léa') => parseIncoming(JSON.stringify({ t: 'hello', id, name, color: '#4fd1a5', routeId }))!;

describe('Salle en ligne', () => {
  it('accueille un cycliste et l’annonce aux autres', () => {
    const r = handle(hello('abcdef1'), null, [], 1);
    expect(r.reply).toMatchObject({ t: 'welcome', you: 'abcdef1', riders: [] });
    expect(r.broadcast).toMatchObject({ t: 'join', rider: { id: 'abcdef1', name: 'Léa' } });
  });

  it('relaie la position', () => {
    const me = handle(hello('abcdef1'), null, [], 1).self!;
    const r = handle(parseIncoming('{"t":"s","d":1234.5,"v":9.2,"p":210}')!, me, [], 5);
    expect(r.broadcast).toEqual({ t: 's', id: 'abcdef1', d: 1234.5, v: 9.2, p: 210, at: 5 });
    expect(r.self!.d).toBe(1234.5);
  });

  it('refuse une autre route, ou une salle pleine', () => {
    const other: Rider = { id: 'zzzzzz1', name: 'A', color: '#fff', routeId: 'macaron', d: 0, v: 0, p: 0, at: 0 };
    expect(handle(hello('abcdef1'), null, [other], 1)).toMatchObject({ reject: true, reply: { code: 'route', routeId: 'macaron' } });
    const full = Array.from({ length: MAX_RIDERS }, (_, i) => ({ ...other, id: `rider${i}x`, routeId: 'fraisier' }));
    expect(handle(hello('abcdef1'), null, full, 1)).toMatchObject({ reject: true, reply: { code: 'full' } });
  });

  it('nettoie et borne tout ce qui arrive', () => {
    const h = parseIncoming(JSON.stringify({ t: 'hello', id: 'abcdef1', name: '<script>Très long nom de cycliste ici</script>', color: 'red', routeId: 'fraisier' }))!;
    expect(h).toMatchObject({ name: 'scriptTrès long nom ', color: '#ff5d8f' });
    expect(parseIncoming('{"t":"s","d":-5,"v":99,"p":99999}')).toEqual({ t: 's', d: 0, v: 40, p: 3000 });
    expect(parseIncoming('{"t":"s","d":"x","v":1,"p":1}')).toBeNull();
    expect(parseIncoming('pas du json')).toBeNull();
    expect(parseIncoming('x'.repeat(600))).toBeNull();
    expect(parseIncoming(JSON.stringify({ t: 'hello', id: 'a b', routeId: 'x' }))).toBeNull();
  });

  it('exige un bonjour avant les positions', () => {
    expect(handle(parseIncoming('{"t":"s","d":1,"v":1,"p":1}')!, null, [], 1).reply).toMatchObject({ t: 'error', code: 'bad' });
  });
});

import { announceRace, recordFinish } from './roomCore';

describe('Courses (serveur)', () => {
  const me: Rider = { id: 'abcdef1', name: 'Léa', color: '#4fd1a5', routeId: 'fraisier', d: 0, v: 0, p: 0, at: 0 };
  const now = 1_000_000_000_000;

  it('annonce une course de groupe, une seule à la fois, départ dans 10 s à 15 min', () => {
    const r = announceRace({ t: 'race', laps: 2, startAt: now + 60_000, name: 'Gâteau Cup' }, me, undefined, now);
    expect(r.race).toMatchObject({ routeId: 'fraisier', laps: 2, startAt: now + 60_000, by: 'Léa', name: 'Gâteau Cup' });
    expect(announceRace({ t: 'race', laps: 2, startAt: now + 5_000, name: 'x' }, me, undefined, now).error).toBeTruthy();
    expect(announceRace({ t: 'race', laps: 2, startAt: now + 60_000, name: 'x' }, me, r.race, now).error).toMatchObject({ message: 'une course est déjà prévue' });
  });

  it('classe les arrivées, une seule par cycliste', () => {
    const race = announceRace({ t: 'race', laps: 1, startAt: now, name: 'x' }, me, undefined, now - 30_000).race!;
    const later = now + 1_300_000;
    let list = recordFinish({ t: 'finish', raceId: race.id, timeS: 1250, distanceM: 10_000, avgW: 230, wkg: 3.3 }, me, race, [], later).results!;
    const other = { ...me, id: 'zzzzzz9', name: 'Max' };
    list = recordFinish({ t: 'finish', raceId: race.id, timeS: 1200, distanceM: 10_000 }, other, race, list, later).results!;
    expect(list.map((r) => r.name)).toEqual(['Max', 'Léa']);
    expect(recordFinish({ t: 'finish', raceId: race.id, timeS: 1100, distanceM: 10_000 }, me, race, list, later).results).toHaveLength(2);
  });

  it('refuse un temps impossible, une course inconnue ou fermée', () => {
    const race = announceRace({ t: 'race', laps: 1, startAt: now, name: 'x' }, me, undefined, now - 30_000).race!;
    expect(recordFinish({ t: 'finish', raceId: race.id, timeS: 200, distanceM: 10_000 }, me, race, [], now + 300_000).error).toMatchObject({ message: 'temps impossible' });
    expect(recordFinish({ t: 'finish', raceId: race.id, timeS: 1200, distanceM: 10_000 }, me, race, [], now + 600_000).error).toMatchObject({ message: 'temps impossible' });
    expect(recordFinish({ t: 'finish', raceId: 'race-inconnue', timeS: 1200, distanceM: 10_000 }, me, race, [], now + 1_300_000).error).toMatchObject({ message: 'course inconnue' });
    expect(recordFinish({ t: 'finish', raceId: race.id, timeS: 1200, distanceM: 10_000 }, me, race, [], now + 4 * 3600_000).error).toMatchObject({ message: 'course fermée' });
  });

  it('accepte les courses programmées d’une route ouverte', () => {
    const start = now - 1_300_000;
    const r = recordFinish({ t: 'finish', raceId: `sched-${start}`, timeS: 1250, distanceM: 10_000 }, me, undefined, [], now);
    expect(r.results).toHaveLength(1);
  });
});

describe('Interrupteur de test', () => {
  it('n’assouplit le contrôle de vitesse que s’il est demandé', () => {
    const me: Rider = { id: 'abcdef1', name: 'Léa', color: '#4fd1a5', routeId: 'fraisier', d: 0, v: 0, p: 0, at: 0 };
    const now = 1_000_000_000_000;
    const race = announceRace({ t: 'race', laps: 1, startAt: now, name: 'x' }, me, undefined, now - 30_000).race!;
    const fast = { t: 'finish' as const, raceId: race.id, timeS: 40, distanceM: 10_000 };
    expect(recordFinish(fast, me, race, [], now + 60_000).error).toBeTruthy();
    expect(recordFinish(fast, me, race, [], now + 60_000, true).results).toHaveLength(1);
  });
});

describe('Salon : départ groupé d’une sortie (0 tour)', () => {
  const me: Rider = { id: 'abcdef1', name: 'Léa', color: '#4fd1a5', routeId: 'fraisier', d: 0, v: 0, p: 0, at: 0 };
  const now = 1_000_000_000_000;
  it('accepte 0 tour, nommé « Sortie de groupe », avec la même règle de départ (10 s à 15 min)', () => {
    const m = parseIncoming(JSON.stringify({ t: 'race', laps: 0, startAt: now + 15_000, name: '' }))!;
    expect(m).toMatchObject({ t: 'race', laps: 0, name: 'Sortie de groupe' });
    const r = announceRace(m as Extract<typeof m, { t: 'race' }>, me, undefined, now);
    expect(r.race).toMatchObject({ laps: 0, startAt: now + 15_000, by: 'Léa' });
    expect(parseIncoming(JSON.stringify({ t: 'race', laps: -1, startAt: now + 15_000 }))).toMatchObject({ laps: 0 });
  });
  it('une sortie de groupe n’a pas d’arrivée ni de classement', () => {
    const r = announceRace({ t: 'race', laps: 0, startAt: now, name: 'Sortie de groupe' }, me, undefined, now - 15_000).race!;
    expect(recordFinish({ t: 'finish', raceId: r.id, timeS: 600, distanceM: 5000 }, me, r, [], now + 700_000).error).toBeTruthy();
  });
});
