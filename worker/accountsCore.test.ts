import { describe, expect, it } from 'vitest';
import { AccountsCore, LINK_TRIES_PER_HOUR, formatLinkCode, isFail, normalizeLinkCode, type KV } from './accountsCore';

function memKV(): KV & { map: Map<string, unknown> } {
  const map = new Map<string, unknown>();
  return {
    map,
    async get<T>(k: string) { return structuredClone(map.get(k)) as T | undefined; },
    async put(k: string, v: unknown) { map.set(k, structuredClone(v)); },
    async delete(k: string) { return map.delete(k); },
  };
}
function setup() {
  let t = 1_000_000;
  const kv = memKV();
  const core = new AccountsCore(kv, () => t);
  return { kv, core, tick: (ms: number) => { t += ms; } };
}
const ok = <T,>(x: T) => {
  if (isFail(x)) throw new Error(`échec inattendu : ${JSON.stringify(x)}`);
  return x as Exclude<T, { error: string }>;
};
const KEY = { id: 'cle-1', publicKey: 'pk', counter: 0 };

describe('comptes : clés d’accès', () => {
  it('première clé : un compte est créé ; une clé déjà connue est refusée', async () => {
    const { core } = setup();
    const a = ok(await core.addCredential(KEY, undefined, 'Anthony'));
    expect(a.creds).toEqual(['cle-1']);
    expect((await core.credential('cle-1'))?.accountId).toBe(a.id);
    expect((await core.addCredential(KEY)) as object).toMatchObject({ error: 'already_registered' });
  });

  it('une clé de plus pour le compte connecté (autre appareil)', async () => {
    const { core } = setup();
    const a = ok(await core.addCredential(KEY, undefined, 'Anthony'));
    const b = ok(await core.addCredential({ ...KEY, id: 'cle-2' }, a.id));
    expect(b.id).toBe(a.id);
    expect(b.creds).toEqual(['cle-1', 'cle-2']);
  });

  it('défi à usage unique, du bon type, valable 5 minutes', async () => {
    const { core, tick } = setup();
    const id = await core.saveChallenge({ challenge: 'abc', kind: 'login' });
    expect((await core.takeChallenge(id, 'register')) as object).toMatchObject({ error: 'expired' });
    const id2 = await core.saveChallenge({ challenge: 'abc', kind: 'login' });
    expect(ok(await core.takeChallenge(id2, 'login')).challenge).toBe('abc');
    expect((await core.takeChallenge(id2, 'login')) as object).toMatchObject({ error: 'expired' });
    const id3 = await core.saveChallenge({ challenge: 'abc', kind: 'login' });
    tick(5 * 60_000 + 1);
    expect((await core.takeChallenge(id3, 'login')) as object).toMatchObject({ error: 'expired' });
    expect((await core.takeChallenge('../../x', 'login')) as object).toMatchObject({ error: 'bad_challenge' });
  });
});

describe('comptes : codes de liaison', () => {
  it('format : 8 caractères faciles à lire, tirets et minuscules acceptés', () => {
    expect(normalizeLinkCode('k7p4-qx2m')).toBe('K7P4QX2M');
    expect(formatLinkCode('K7P4QX2M')).toBe('K7P4-QX2M');
    for (const bad of ['K7P4QX2', 'K7P4QX2M9', 'K0P4QX2M', 'IL1OABCD', 42]) expect(normalizeLinkCode(bad)).toBeNull();
  });

  it('relie un appareil au compte, une seule fois, pendant 10 minutes', async () => {
    const { core, tick, kv } = setup();
    const a = ok(await core.addCredential(KEY, undefined, 'Anthony'));
    const { code } = await core.createLink(a);
    expect(JSON.stringify([...kv.map.keys()])).not.toContain(code);
    const r = ok(await core.useLink(formatLinkCode(code).toLowerCase(), 'ip'));
    expect(r.account.id).toBe(a.id);
    expect(ok(await core.session(`Bearer ${r.token}`)).account.id).toBe(a.id);
    expect((await core.useLink(code, 'ip')) as object).toMatchObject({ error: 'bad_link' });
    const { code: c2 } = await core.createLink(a);
    tick(10 * 60_000 + 1);
    expect((await core.useLink(c2, 'ip')) as object).toMatchObject({ error: 'bad_link' });
  });

  it('essais limités par IP (on ne devine pas un code au hasard)', async () => {
    const { core } = setup();
    for (let i = 0; i < LINK_TRIES_PER_HOUR; i++) expect((await core.useLink('AAAAAAAA', 'ip9')) as object).toMatchObject({ error: 'bad_link' });
    expect((await core.useLink('AAAAAAAA', 'ip9')) as object).toMatchObject({ error: 'too_many', status: 429 });
  });
});

describe('comptes : session et données', () => {
  it('lire, enregistrer (taille et format contrôlés), se déconnecter', async () => {
    const { core, kv } = setup();
    const a = ok(await core.addCredential(KEY, undefined, 'Anthony'));
    const token = await core.newSession(a.id);
    expect(JSON.stringify([...kv.map.keys()])).not.toContain(token);
    const s = ok(await core.session(`Bearer ${token}`));
    ok(await core.save(s.account, { 'bikecake.ftp.v1': '250' }));
    expect(ok(await core.session(`Bearer ${token}`)).account.data).toEqual({ 'bikecake.ftp.v1': '250' });
    expect((await core.save(s.account, { 'autre.cle': 'x' })) as object).toMatchObject({ error: 'bad_data' });
    expect((await core.save(s.account, { 'bikecake.x': 3 })) as object).toMatchObject({ error: 'bad_data' });
    expect((await core.save(s.account, { 'bikecake.x': 'a'.repeat(120_000) })) as object).toMatchObject({ error: 'too_big', status: 413 });
    expect((await core.session('Bearer faux-jeton-de-session-123456')) as object).toMatchObject({ status: 401 });
    expect((await core.session(null)) as object).toMatchObject({ status: 401 });
    await core.logout(s.key);
    expect((await core.session(`Bearer ${token}`)) as object).toMatchObject({ status: 401 });
  });

  it('supprimer son compte efface ses clés, ses données et ses sessions', async () => {
    const { core } = setup();
    const a = ok(await core.addCredential(KEY, undefined, 'Anthony'));
    const t1 = await core.newSession(a.id);
    const t2 = await core.newSession(a.id);
    const s = ok(await core.session(`Bearer ${t1}`));
    await core.remove(s.account, s.key);
    expect(await core.credential('cle-1')).toBeUndefined();
    expect((await core.session(`Bearer ${t2}`)) as object).toMatchObject({ status: 401 });
  });

  it('session expirée au bout de 180 jours', async () => {
    const { core, tick } = setup();
    const a = ok(await core.addCredential(KEY, undefined, 'Anthony'));
    const token = await core.newSession(a.id);
    tick(181 * 24 * 3600_000);
    expect((await core.session(`Bearer ${token}`)) as object).toMatchObject({ status: 401 });
  });
});

describe('comptes : noms uniques', () => {
  it('normalise le nom ; majuscules et accents ne comptent pas', async () => {
    const { normalizeName } = await import('./accountsCore');
    expect(normalizeName('  Léa   Martin ')).toEqual({ display: 'Léa Martin', key: 'leamartin' });
    expect(normalizeName('LEA-martin')?.key).toBe('leamartin');
    for (const bad of ['a', '', '   ', '<script>', 'x'.repeat(21), '-abc', 42]) expect(normalizeName(bad)).toBeNull();
  });

  it('un nom pris ne peut pas servir à un autre compte ; on le garde en se renommant', async () => {
    const { core } = setup();
    const a = ok(await core.addCredential({ ...KEY }, undefined, 'Léa'));
    expect(a.name).toBe('Léa');
    expect((await core.addCredential({ ...KEY, id: 'cle-2' }, undefined, 'lea')) as object).toMatchObject({ error: 'name_taken', status: 409 });
    expect(ok(await core.nameAvailable('LÉA'))).toEqual({ name: 'LÉA', available: false });
    expect(ok(await core.nameAvailable('Léa', a.id)).available).toBe(true);
    expect(ok(await core.nameAvailable('Sam')).available).toBe(true);
    const b = ok(await core.addCredential({ ...KEY, id: 'cle-3' }, undefined, 'Sam'));
    expect((await core.rename(b, 'léa')) as object).toMatchObject({ error: 'name_taken' });
    const a2 = ok(await core.rename(a, 'Léa la grimpeuse'));
    expect(a2.name).toBe('Léa la grimpeuse');
    // l'ancien nom est libéré
    expect(ok(await core.nameAvailable('Léa')).available).toBe(true);
  });

  it('un nouveau compte sans nom valable est refusé ; supprimer le compte libère le nom', async () => {
    const { core } = setup();
    expect((await core.addCredential({ ...KEY })) as object).toMatchObject({ error: 'bad_name' });
    const a = ok(await core.addCredential({ ...KEY }, undefined, 'Noé'));
    const t = await core.newSession(a.id);
    const s = ok(await core.session(`Bearer ${t}`));
    await core.remove(s.account, s.key);
    expect(ok(await core.nameAvailable('noe')).available).toBe(true);
  });
});
