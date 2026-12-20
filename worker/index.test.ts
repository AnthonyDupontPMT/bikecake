import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { type Env } from './index';

const assets = { fetch: vi.fn(async () => new Response('app')) };
const env = (withSecrets = true): Env => ({
  ASSETS: assets,
  ...(withSecrets ? { STRAVA_CLIENT_ID: '12345', STRAVA_CLIENT_SECRET: 'chut' } : {}),
});
const call = (path: string, init?: RequestInit, e = env()) => worker.fetch(new Request(`https://bikecake.example${path}`, init), e);

afterEach(() => vi.unstubAllGlobals());

describe('Worker Strava', () => {
  it('sert l’app pour tout ce qui n’est pas /api', async () => {
    const res = await call('/');
    expect(await res.text()).toBe('app');
  });

  it('répond 404 (pas la page de l’app) pour un fichier /assets/ absent', async () => {
    assets.fetch.mockImplementationOnce(async () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html; charset=utf-8' } }));
    const missing = await call('/assets/world3d-ANCIEN.js');
    expect(missing.status).toBe(404);
    expect(missing.headers.get('cache-control')).toBe('no-store');
    assets.fetch.mockImplementationOnce(async () => new Response('export {}', { headers: { 'content-type': 'text/javascript' } }));
    expect((await call('/assets/world3d-NOUVEAU.js')).status).toBe(200);
  });

  it('comptes : désactivés tant que le Durable Object n’est pas lié', async () => {
    expect(await (await call('/api/auth/config')).json()).toEqual({ enabled: false });
    expect((await call('/api/auth/start', { method: 'POST', body: '{}' })).status).toBe(503);
  });

  it('comptes : relayés au Durable Object « main »', async () => {
    const seen: string[] = [];
    const ns = { idFromName: (n: string) => n, get: (id: unknown) => ({ fetch: async (r: Request) => { seen.push(`${String(id)} ${new URL(r.url).pathname}`); return Response.json({ ok: true }); } }) };
    const r = await worker.fetch(new Request('https://bikecake.example/api/account'), { ...env(), ACCOUNTS: ns });
    expect(r.status).toBe(200);
    expect(seen).toEqual(['main /api/account']);
  });

  it('dit si Strava est configuré, sans jamais renvoyer le secret', async () => {
    const on = await (await call('/api/strava/config')).json();
    expect(on).toEqual({ enabled: true, clientId: '12345' });
    expect(JSON.stringify(on)).not.toContain('chut');
    const off = await (await call('/api/strava/config', undefined, env(false))).json();
    expect(off.enabled).toBe(false);
    expect((await call('/api/strava/token', { method: 'POST', body: '{}' }, env(false))).status).toBe(503);
  });

  it('échange le code contre des jetons, avec le secret côté serveur', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ access_token: 'A', refresh_token: 'R', expires_at: 99, athlete: { firstname: 'Anthony', city: 'x' } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const res = await call('/api/strava/token', { method: 'POST', body: JSON.stringify({ code: 'abc' }) });
    expect(await res.json()).toEqual({ access_token: 'A', refresh_token: 'R', expires_at: 99, athlete: { firstname: 'Anthony' } });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://www.strava.com/oauth/token');
    expect(JSON.parse(init.body as string)).toEqual({ client_id: '12345', client_secret: 'chut', code: 'abc', grant_type: 'authorization_code' });
  });

  it('rafraîchit un jeton expiré', async () => {
    const fetchMock = vi.fn(async () => Response.json({ access_token: 'B', refresh_token: 'R2', expires_at: 199 }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await call('/api/strava/refresh', { method: 'POST', body: JSON.stringify({ refresh_token: 'R' }) });
    expect((await res.json()).access_token).toBe('B');
    expect(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).grant_type).toBe('refresh_token');
  });

  it('signale un refus de Strava', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ message: 'Bad Request' }, { status: 400 })));
    const res = await call('/api/strava/token', { method: 'POST', body: JSON.stringify({ code: 'x' }) });
    expect(res.status).toBe(502);
    expect((await res.json()).message).toBe('Bad Request');
  });

  it('relaie l’envoi du fichier FIT, marqué « home trainer »', async () => {
    const fetchMock = vi.fn(async () => Response.json({ id: 777, status: 'Your activity is still being processed.' }, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const form = new FormData();
    form.set('file', new Blob([new Uint8Array([1, 2, 3])]), 'x.fit');
    form.set('name', 'Sortie du soir');
    form.set('external_id', 'ride-1');
    const res = await call('/api/strava/upload', { method: 'POST', body: form, headers: { authorization: 'Bearer A' } });
    expect(res.status).toBe(201);
    expect((await res.json()).id).toBe(777);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://www.strava.com/api/v3/uploads');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer A');
    const sent = init.body as FormData;
    expect(sent.get('data_type')).toBe('fit');
    expect(sent.get('trainer')).toBe('1');
    expect(sent.get('name')).toBe('Sortie du soir');
    expect((sent.get('file') as Blob).size).toBe(3);
  });

  it('exige un jeton pour envoyer et suivre un envoi', async () => {
    expect((await call('/api/strava/upload', { method: 'POST' })).status).toBe(401);
    const fetchMock = vi.fn(async () => Response.json({ id: 777, activity_id: 42, status: 'Your activity is ready.' }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await call('/api/strava/upload/777', { headers: { authorization: 'Bearer A' } });
    expect((await res.json()).activity_id).toBe(42);
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('https://www.strava.com/api/v3/uploads/777');
  });
});
