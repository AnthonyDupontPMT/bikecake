// Worker Cloudflare de BikeCake : sert l'app (dist/) et relaie Strava.
// Le secret Strava reste ici, côté serveur : il n'est jamais envoyé au navigateur.
// Secrets à créer dans Cloudflare (Worker → Settings → Variables and Secrets) :
//   STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET

export { Room } from './room';
export { Accounts } from './accounts';
export { SensorLink } from './sensorLink';
import { channelFor } from './sensorCore';

export interface Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  ROOMS?: CfDurableObjectNamespace;
  /** Comptes (clés d'accès) : une seule instance, « main ». */
  ACCOUNTS?: CfDurableObjectNamespace;
  /** Téléphone capteur ↔ écran de la sortie : une instance par compte ou par code. */
  SENSORS?: CfDurableObjectNamespace;
  STRAVA_CLIENT_ID?: string;
  STRAVA_CLIENT_SECRET?: string;
}

const STRAVA_TOKEN_URL = 'https://www.strava.com/oauth/token';
const STRAVA_UPLOADS_URL = 'https://www.strava.com/api/v3/uploads';

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

const configured = (env: Env) => Boolean(env.STRAVA_CLIENT_ID && env.STRAVA_CLIENT_SECRET);

/** Ne renvoie au navigateur que ce dont il a besoin (pas de données superflues de Strava). */
function tokenPayload(t: Record<string, unknown>) {
  const athlete = (t.athlete ?? {}) as Record<string, unknown>;
  return {
    access_token: t.access_token,
    refresh_token: t.refresh_token,
    expires_at: t.expires_at,
    athlete: athlete.firstname ? { firstname: athlete.firstname } : undefined,
  };
}

async function exchange(env: Env, params: Record<string, string>): Promise<Response> {
  const res = await fetch(STRAVA_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET, ...params }),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) return json({ error: 'strava_refused', status: res.status, message: body.message ?? 'refus de Strava' }, 502);
  return json(tokenPayload(body));
}

async function handleApi(req: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname;
  if (path.startsWith('/api/auth/') || path === '/api/account' || path.startsWith('/api/account/')) {
    if (!env.ACCOUNTS) return path === '/api/auth/config' ? json({ enabled: false }) : json({ error: 'accounts_disabled' }, 503);
    return env.ACCOUNTS.get(env.ACCOUNTS.idFromName('main')).fetch(req);
  }
  // Téléphone capteur : /api/sensor?role=sensor|display&token=… (même compte) ou &code=ABC234
  if (path === '/api/sensor') {
    if (!env.SENSORS) return json({ error: 'sensor_unavailable' }, 503);
    const token = url.searchParams.get('token');
    let accountId: string | null = null;
    if (token) {
      if (!env.ACCOUNTS) return json({ error: 'accounts_disabled' }, 503);
      const who = await env.ACCOUNTS.get(env.ACCOUNTS.idFromName('main')).fetch(
        new Request(new URL('/api/account/id', url), { headers: { authorization: `Bearer ${token}` } }),
      );
      if (!who.ok) return json({ error: 'not_signed_in' }, 401);
      accountId = ((await who.json()) as { id?: string }).id ?? null;
    }
    const channel = channelFor({ accountId, code: url.searchParams.get('code') });
    if (!channel) return json({ error: 'bad_channel' }, 400);
    return env.SENSORS.get(env.SENSORS.idFromName(channel)).fetch(req);
  }
  const room = path.match(/^\/api\/room\/([a-z0-9-]{3,40})$/);
  if (room) {
    if (!env.ROOMS) return json({ error: 'online_unavailable' }, 503);
    return env.ROOMS.get(env.ROOMS.idFromName(room[1])).fetch(req);
  }
  if (path === '/api/strava/config' && req.method === 'GET') {
    return json({ enabled: configured(env), clientId: configured(env) ? env.STRAVA_CLIENT_ID : undefined });
  }
  if (!configured(env)) return json({ error: 'strava_not_configured' }, 503);

  if (path === '/api/strava/token' && req.method === 'POST') {
    const { code } = (await req.json().catch(() => ({}))) as { code?: string };
    if (!code) return json({ error: 'missing_code' }, 400);
    return exchange(env, { code, grant_type: 'authorization_code' });
  }
  if (path === '/api/strava/refresh' && req.method === 'POST') {
    const { refresh_token } = (await req.json().catch(() => ({}))) as { refresh_token?: string };
    if (!refresh_token) return json({ error: 'missing_refresh_token' }, 400);
    return exchange(env, { refresh_token, grant_type: 'refresh_token' });
  }

  const auth = req.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return json({ error: 'missing_token' }, 401);

  if (path === '/api/strava/upload' && req.method === 'POST') {
    const form = await req.formData().catch(() => null);
    const file = form?.get('file');
    if (!form || !file || typeof file === 'string') return json({ error: 'missing_file' }, 400);
    const out = new FormData();
    out.set('file', file, 'bikecake.fit');
    out.set('data_type', 'fit');
    out.set('trainer', '1');
    for (const k of ['name', 'external_id', 'description']) {
      const v = form.get(k);
      if (typeof v === 'string' && v) out.set(k, v.slice(0, 255));
    }
    const res = await fetch(STRAVA_UPLOADS_URL, { method: 'POST', headers: { authorization: auth }, body: out });
    return json(await res.json().catch(() => ({})), res.status);
  }
  const m = path.match(/^\/api\/strava\/upload\/(\d+)$/);
  if (m && req.method === 'GET') {
    const res = await fetch(`${STRAVA_UPLOADS_URL}/${m[1]}`, { headers: { authorization: auth } });
    return json(await res.json().catch(() => ({})), res.status);
  }
  return json({ error: 'not_found' }, 404);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(req, env, url);
      } catch (err) {
        return json({ error: 'server_error', message: err instanceof Error ? err.message : String(err) }, 500);
      }
    }
    const res = await env.ASSETS.fetch(req);
    // Un fichier /assets/* absent (ancienne version, renommé au déploiement) ne doit pas recevoir
    // la page de l'app (200 text/html) : le navigateur échouerait à charger le module et le service
    // worker garderait cette fausse réponse. On répond 404, et l'app se recharge proprement.
    if (url.pathname.startsWith('/assets/') && (res.headers.get('content-type') ?? '').includes('text/html')) {
      return new Response('Fichier introuvable (nouvelle version publiée).', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    return res;
  },
};
