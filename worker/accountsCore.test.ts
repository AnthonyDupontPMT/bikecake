import { describe, expect, it } from 'vitest';
import { AccountsCore, CODE_MAX_TRIES, isFail, normalizeEmail, type KV } from './accountsCore';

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

describe('comptes : code par courriel', () => {
  it('normalise et valide l’adresse', () => {
    expect(normalizeEmail('  Anthony@Exemple.CA ')).toBe('anthony@exemple.ca');
    for (const bad of ['', 'pas-une-adresse', 'a@b', 'a b@c.de', 'x@y.z', 42, null]) expect(normalizeEmail(bad)).toBeNull();
  });

  it('code juste : compte créé, jeton de session ; le code ne sert qu’une fois', async () => {
    const { core, kv } = setup();
    const { code, email } = ok(await core.start('lea@exemple.ca', '1.2.3.4'));
    expect(code).toMatch(/^\d{6}$/);
    // jamais stocké en clair
    expect(JSON.stringify([...kv.map.values()])).not.toContain(`"${code}"`);
    const v = ok(await core.verify(email, code));
    expect(v.created).toBe(true);
    expect(v.token.length).toBeGreaterThanOrEqual(40);
    expect(JSON.stringify([...kv.map.keys()])).not.toContain(v.token);
    const again = await core.verify(email, code);
    expect(isFail(again) && again.error).toBe('expired');
  });

  it('même adresse : on retrouve le même compte (un 2e appareil peut demander son code tout de suite)', async () => {
    const { core } = setup();
    const a = ok(await core.verify('lea@exemple.ca', ok(await core.start('lea@exemple.ca', 'ip')).code));
    const b = ok(await core.verify('LEA@exemple.ca', ok(await core.start('Lea@Exemple.ca', 'ip')).code));
    expect(b.created).toBe(false);
    expect(b.account.id).toBe(a.account.id);
  });

  it('code faux : 5 essais au plus, puis le code est brûlé', async () => {
    const { core } = setup();
    const { code } = ok(await core.start('lea@exemple.ca', 'ip'));
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 1; i < CODE_MAX_TRIES; i++) expect((await core.verify('lea@exemple.ca', wrong)) as object).toMatchObject({ error: 'wrong_code' });
    expect((await core.verify('lea@exemple.ca', wrong)) as object).toMatchObject({ error: 'expired' });
    expect((await core.verify('lea@exemple.ca', code)) as object).toMatchObject({ error: 'expired' });
  });

  it('le code expire après 10 minutes', async () => {
    const { core, tick } = setup();
    const { code } = ok(await core.start('lea@exemple.ca', 'ip'));
    tick(10 * 60_000 + 1);
    expect((await core.verify('lea@exemple.ca', code)) as object).toMatchObject({ error: 'expired' });
  });

  it('limites d’envoi : 1 par minute, 5 par heure par adresse, 20 par heure par IP', async () => {
    const { core, tick } = setup();
    ok(await core.start('lea@exemple.ca', 'ip1'));
    expect((await core.start('lea@exemple.ca', 'ip1')) as object).toMatchObject({ error: 'too_soon', status: 429 });
    for (let i = 0; i < 4; i++) { tick(61_000); ok(await core.start('lea@exemple.ca', 'ip1')); }
    tick(61_000);
    expect((await core.start('lea@exemple.ca', 'ip1')) as object).toMatchObject({ error: 'too_many' });
    tick(3600_000);
    ok(await core.start('lea@exemple.ca', 'ip1'));
    // une même IP ne peut pas arroser des centaines d'adresses
    let refused = 0;
    for (let i = 0; i < 25; i++) if (isFail(await core.start(`x${i}@exemple.ca`, 'ip2'))) refused++;
    expect(refused).toBe(5);
  });
});

describe('comptes : session et données', () => {
  it('session : lire, enregistrer (taille et format contrôlés), se déconnecter, supprimer', async () => {
    const { core } = setup();
    const v = ok(await core.verify('lea@exemple.ca', ok(await core.start('lea@exemple.ca', 'ip')).code));
    const s = ok(await core.session(`Bearer ${v.token}`));
    expect(s.account.email).toBe('lea@exemple.ca');
    expect((await core.session('Bearer faux-jeton-de-session-123456')) as object).toMatchObject({ status: 401 });
    expect((await core.session(null)) as object).toMatchObject({ status: 401 });

    ok(await core.save(s.account, { 'bikecake.ftp.v1': '250' }));
    expect((ok(await core.session(`Bearer ${v.token}`))).account.data).toEqual({ 'bikecake.ftp.v1': '250' });
    expect((await core.save(s.account, { 'autre.cle': 'x' })) as object).toMatchObject({ error: 'bad_data' });
    expect((await core.save(s.account, { 'bikecake.x': 3 })) as object).toMatchObject({ error: 'bad_data' });
    expect((await core.save(s.account, { 'bikecake.x': 'a'.repeat(120_000) })) as object).toMatchObject({ error: 'too_big', status: 413 });

    await core.logout(s.key);
    expect((await core.session(`Bearer ${v.token}`)) as object).toMatchObject({ status: 401 });
  });

  it('supprimer son compte efface ses données ; une nouvelle connexion repart de zéro', async () => {
    const { core, tick } = setup();
    const v = ok(await core.verify('lea@exemple.ca', ok(await core.start('lea@exemple.ca', 'ip')).code));
    const s = ok(await core.session(`Bearer ${v.token}`));
    ok(await core.save(s.account, { 'bikecake.ftp.v1': '250' }));
    await core.remove(s.account, s.key);
    expect((await core.session(`Bearer ${v.token}`)) as object).toMatchObject({ status: 401 });
    tick(61_000);
    const n = ok(await core.verify('lea@exemple.ca', ok(await core.start('lea@exemple.ca', 'ip')).code));
    expect(n.created).toBe(true);
    expect(n.account.data).toBeNull();
  });

  it('session expirée au bout de 180 jours', async () => {
    const { core, tick } = setup();
    const v = ok(await core.verify('lea@exemple.ca', ok(await core.start('lea@exemple.ca', 'ip')).code));
    tick(181 * 24 * 3600_000);
    expect((await core.session(`Bearer ${v.token}`)) as object).toMatchObject({ status: 401 });
  });
});
