// Durable Object « Accounts » : une seule instance garde les comptes (stockage SQLite du Durable Object).
// Routes (relayées par le Worker) :
//   GET    /api/auth/config     → { enabled }        (comptes actifs si l'envoi de courriels est configuré)
//   POST   /api/auth/start      { email }            → envoie un code à 6 chiffres
//   POST   /api/auth/verify     { email, code }      → { token, account, data }
//   POST   /api/auth/logout                          (Authorization: Bearer …)
//   GET    /api/account                              → { account, data, updated }
//   PUT    /api/account         { data }             → { updated }
//   DELETE /api/account                              → supprime le compte et ses données

import { AccountsCore, isFail, type AccountRec, type Fail } from './accountsCore';
import { mailConfigured, sendCode, type MailEnv } from './mail';

export interface AccountsEnv extends MailEnv {
  /** Tests locaux seulement (`npm run dev:worker:test`) : le code est renvoyé dans la réponse au lieu d'un courriel. */
  DEV_AUTH_ECHO?: string;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const fail = (f: Fail) => json({ error: f.error, retryInS: f.retryInS }, f.status);
const publicAccount = (a: AccountRec) => ({ id: a.id, email: a.email, created: a.created });

export class Accounts {
  private readonly core: AccountsCore;

  constructor(ctx: CfDurableObjectState, private readonly env: AccountsEnv) {
    this.core = new AccountsCore(ctx.storage);
  }

  private echo = false;

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    // Le code renvoyé dans la réponse : seulement en test local, jamais sur un vrai domaine
    this.echo = this.env?.DEV_AUTH_ECHO === '1' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
    const path = url.pathname;
    const enabled = mailConfigured(this.env) || this.echo;
    if (path === '/api/auth/config' && req.method === 'GET') return json({ enabled });

    if (path === '/api/auth/start' && req.method === 'POST') {
      if (!enabled) return json({ error: 'accounts_disabled' }, 503);
      const body = (await req.json().catch(() => ({}))) as { email?: unknown };
      const r = await this.core.start(body.email, req.headers.get('cf-connecting-ip') ?? '');
      if (isFail(r)) return fail(r);
      if (this.echo) return json({ ok: true, devCode: r.code });
      const sent = await sendCode(this.env, r.email, r.code);
      return sent ? json({ ok: true }) : json({ error: 'mail_failed' }, 502);
    }

    if (path === '/api/auth/verify' && req.method === 'POST') {
      const body = (await req.json().catch(() => ({}))) as { email?: unknown; code?: unknown };
      const r = await this.core.verify(body.email, body.code);
      if (isFail(r)) return fail(r);
      return json({ token: r.token, account: publicAccount(r.account), data: r.account.data, updated: r.account.updated, created: r.created });
    }

    const s = await this.core.session(req.headers.get('authorization'));
    if (isFail(s)) return fail(s);

    if (path === '/api/auth/logout' && req.method === 'POST') {
      await this.core.logout(s.key);
      return json({ ok: true });
    }
    if (path === '/api/account') {
      if (req.method === 'GET') return json({ account: publicAccount(s.account), data: s.account.data, updated: s.account.updated });
      if (req.method === 'PUT') {
        const text = await req.text();
        if (text.length > 400_000) return json({ error: 'too_big' }, 413);
        let body: { data?: unknown };
        try {
          body = JSON.parse(text);
        } catch {
          return json({ error: 'bad_data' }, 400);
        }
        const r = await this.core.save(s.account, body.data);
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
