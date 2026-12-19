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
