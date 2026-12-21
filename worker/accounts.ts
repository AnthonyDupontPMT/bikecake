// Durable Object « Accounts » : une seule instance garde les comptes (stockage SQLite du Durable Object).
// Connexion par clé d'accès (WebAuthn) ; code de liaison pour les navigateurs sans clé d'accès.
// Routes (relayées par le Worker) :
//   GET    /api/auth/config                → { enabled: true }
//   POST   /api/auth/register/options     { name }             → options de création de clé (+ challengeId)
//                                          (avec Authorization : ajoute une clé au compte connecté)
//   POST   /api/auth/register/verify      { challengeId, response } → { token, account, data }
//   POST   /api/auth/login/options                              → options de connexion (+ challengeId)
//   POST   /api/auth/login/verify         { challengeId, response } → { token, account, data }
//   POST   /api/auth/link                 (Authorization)        → { code, expires } : relier un autre appareil
//   POST   /api/auth/link/use             { code }               → { token, account, data }
//   POST   /api/auth/logout               (Authorization)
//   GET    /api/account                   (Authorization)        → { account, data, updated }
//   PUT    /api/account                   { data }               → { updated }
//   DELETE /api/account                                          → supprime le compte, ses clés et ses données

import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type AuthenticatorTransport, type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import { AccountsCore, OPTIONS_PER_HOUR, formatLinkCode, isFail, type AccountRec, type Fail } from './accountsCore';

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const fail = (f: Fail) => json({ error: f.error, retryInS: f.retryInS }, f.status);
const publicAccount = (a: AccountRec) => ({ id: a.id, created: a.created, keys: a.creds.length, name: a.name });
const session = (token: string, a: AccountRec) => json({ token, account: publicAccount(a), data: a.data, updated: a.updated });

/** Origine attendue : celle de la page, seulement si elle est bien sur ce domaine (la clé est liée au domaine). */
function originOf(req: Request): { rpID: string; origin: string } | null {
  const url = new URL(req.url);
  const origin = req.headers.get('origin');
  if (!origin) return null;
  try {
    const o = new URL(origin);
    // En local (npm run dev), le relais de Vite réécrit l'hôte en 127.0.0.1 : c'est la même machine
    const loopback = (h: string) => h === 'localhost' || h === '127.0.0.1';
    if (o.hostname !== url.hostname && !(loopback(o.hostname) && loopback(url.hostname))) return null;
    if (o.protocol !== 'https:' && !loopback(o.hostname)) return null;
    return { rpID: o.hostname, origin: o.origin };
  } catch {
    return null;
  }
}

export class Accounts {
  private readonly core: AccountsCore;

  constructor(ctx: CfDurableObjectState) {
    this.core = new AccountsCore(ctx.storage);
  }

  async fetch(req: Request): Promise<Response> {
    const path = new URL(req.url).pathname;
    const ip = req.headers.get('cf-connecting-ip') ?? '';
    if (path === '/api/auth/config' && req.method === 'GET') return json({ enabled: true });
    if (req.method !== 'POST' && !path.startsWith('/api/account')) return json({ error: 'not_found' }, 404);
    const body = req.method === 'POST' || req.method === 'PUT' ? await req.text() : '';
    if (body.length > 400_000) return json({ error: 'too_big' }, 413);
    let input: Record<string, unknown> = {};
    try {
      input = body ? JSON.parse(body) : {};
    } catch {
      return json({ error: 'bad_request' }, 400);
    }
    const auth = req.headers.get('authorization');

    // ---------- Clé d'accès : création (nouveau compte, ou clé de plus pour le compte connecté) ----------
    if (path === '/api/auth/register/options') {
      const where = originOf(req);
      if (!where) return json({ error: 'bad_origin' }, 400);
      const limited = await this.core.allow('options', ip, OPTIONS_PER_HOUR);
      if (limited) return fail(limited);
      let existing: AccountRec | undefined;
      if (auth) {
        const s = await this.core.session(auth);
        if (isFail(s)) return fail(s);
        existing = s.account;
      }
      // Nouveau compte : un nom libre est obligatoire ; clé de plus pour un compte connecté : son nom
      let name = existing?.name ?? 'Cycliste';
      if (!existing) {
        const n = await this.core.nameAvailable(input.name);
        if (isFail(n)) return fail(n);
        if (!n.available) return json({ error: 'name_taken' }, 409);
        name = n.name;
      }
      const options = await generateRegistrationOptions({
        rpName: 'BikeCake',
        rpID: where.rpID,
        userName: `${name} · BikeCake`,
        userDisplayName: name,
        attestationType: 'none',
        authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
        excludeCredentials: existing ? existing.creds.map((id) => ({ id })) : [],
      });
      const challengeId = await this.core.saveChallenge({ challenge: options.challenge, kind: 'register', accountId: existing?.id, name: existing ? undefined : name });
      return json({ challengeId, options });
    }
    if (path === '/api/auth/register/verify') {
      const where = originOf(req);
      if (!where) return json({ error: 'bad_origin' }, 400);
      const c = await this.core.takeChallenge(input.challengeId, 'register');
      if (isFail(c)) return fail(c);
      let info;
      try {
        const v = await verifyRegistrationResponse({
          response: input.response as RegistrationResponseJSON,
          expectedChallenge: c.challenge, expectedOrigin: where.origin, expectedRPID: where.rpID, requireUserVerification: false,
        });
        if (!v.verified || !v.registrationInfo) return json({ error: 'not_verified' }, 400);
        info = v.registrationInfo;
      } catch {
        return json({ error: 'not_verified' }, 400);
      }
      const account = await this.core.addCredential({
        id: info.credential.id, publicKey: isoBase64URL.fromBuffer(info.credential.publicKey),
        counter: info.credential.counter, transports: info.credential.transports,
      }, c.accountId, c.name);
      if (isFail(account)) return fail(account);
      return session(await this.core.newSession(account.id), account);
    }

    // ---------- Clé d'accès : connexion ----------
    if (path === '/api/auth/login/options') {
      const where = originOf(req);
      if (!where) return json({ error: 'bad_origin' }, 400);
      const limited = await this.core.allow('options', ip, OPTIONS_PER_HOUR);
      if (limited) return fail(limited);
      const options = await generateAuthenticationOptions({ rpID: where.rpID, userVerification: 'preferred' });
      const challengeId = await this.core.saveChallenge({ challenge: options.challenge, kind: 'login' });
      return json({ challengeId, options });
    }
    if (path === '/api/auth/login/verify') {
      const where = originOf(req);
      if (!where) return json({ error: 'bad_origin' }, 400);
      const c = await this.core.takeChallenge(input.challengeId, 'login');
      if (isFail(c)) return fail(c);
      const response = input.response as AuthenticationResponseJSON;
      const cred = await this.core.credential(response?.id);
      if (!cred) return json({ error: 'unknown_key' }, 400);
      try {
        const v = await verifyAuthenticationResponse({
          response, expectedChallenge: c.challenge, expectedOrigin: where.origin, expectedRPID: where.rpID, requireUserVerification: false,
          credential: { id: cred.id, publicKey: isoBase64URL.toBuffer(cred.publicKey), counter: cred.counter, transports: cred.transports as AuthenticatorTransport[] | undefined },
        });
        if (!v.verified) return json({ error: 'not_verified' }, 400);
        await this.core.bumpCounter(cred, v.authenticationInfo.newCounter);
      } catch {
        return json({ error: 'not_verified' }, 400);
      }
      const account = await this.core.account(cred.accountId);
      if (!account) return json({ error: 'unknown_key' }, 400);
      return session(await this.core.newSession(account.id), account);
    }

    // ---------- Nom : libre ? ----------
    if (path === '/api/auth/name') {
      const limited = await this.core.allow('names', ip, 300);
      if (limited) return fail(limited);
      const s0 = auth ? await this.core.session(auth) : null;
      const r = await this.core.nameAvailable(input.name, s0 && !isFail(s0) ? s0.account.id : undefined);
      return isFail(r) ? fail(r) : json(r);
    }

    // ---------- Code de liaison ----------
    if (path === '/api/auth/link/use') {
      const r = await this.core.useLink(input.code, ip);
      return isFail(r) ? fail(r) : session(r.token, r.account);
    }

    const s = await this.core.session(auth);
    if (isFail(s)) return fail(s);

    if (path === '/api/auth/link') {
      const l = await this.core.createLink(s.account);
      return json({ code: formatLinkCode(l.code), expires: l.expires });
    }
    if (path === '/api/auth/logout') {
      await this.core.logout(s.key);
      return json({ ok: true });
    }
    // Identifiant seul (pour lier un téléphone capteur au même compte)
    if (path === '/api/account/id' && req.method === 'GET') return json({ id: s.account.id });
    if (path === '/api/account/name' && req.method === 'POST') {
      const r = await this.core.rename(s.account, input.name);
      return isFail(r) ? fail(r) : json({ account: publicAccount(r) });
    }
    if (path === '/api/account') {
      if (req.method === 'GET') return json({ account: publicAccount(s.account), data: s.account.data, updated: s.account.updated });
      if (req.method === 'PUT') {
        const r = await this.core.save(s.account, input.data);
        return isFail(r) ? fail(r) : json(r);
      }
      if (req.method === 'DELETE') {
        await this.core.remove(s.account, s.key);
        return json({ ok: true });
      }
    }
    return json({ error: 'not_found' }, 404);
  }
}
