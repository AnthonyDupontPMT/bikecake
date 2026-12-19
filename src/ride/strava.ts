// Côté app : connexion Strava (OAuth) et envoi des sorties, via le Worker (/api/strava/*).

import { encodeFit, fitFileName } from './fit';
import type { Ride } from './recorder';

const KEY = 'bikecake.strava.v1';

export interface StravaTokens {
  access_token: string;
  refresh_token: string;
  expires_at: number; // secondes
  athlete?: { firstname?: string };
}

export function loadTokens(): StravaTokens | null {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return t?.access_token ? t : null;
  } catch {
    return null;
  }
}

function saveTokens(t: StravaTokens | null): void {
  try {
    if (t) localStorage.setItem(KEY, JSON.stringify(t));
    else localStorage.removeItem(KEY);
  } catch {
    /* stockage indisponible */
  }
}

export const disconnectStrava = () => saveTokens(null);

export async function stravaConfig(): Promise<{ enabled: boolean; clientId?: string }> {
  try {
    const res = await fetch('/api/strava/config');
    if (!res.ok) return { enabled: false };
    return await res.json();
  } catch {
    return { enabled: false }; // pas de Worker (ex. npm run dev) : Strava indisponible
  }
}

const redirectUri = () => `${location.origin}${location.pathname}`;

/** Part sur la page d'autorisation Strava ; le retour arrive sur l'app avec ?code=… */
export function startStravaLogin(clientId: string): void {
  const u = new URL('https://www.strava.com/oauth/authorize');
  u.searchParams.set('client_id', clientId);
  u.searchParams.set('redirect_uri', redirectUri());
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('approval_prompt', 'auto');
  u.searchParams.set('scope', 'activity:write');
  u.searchParams.set('state', 'bikecake');
  location.assign(u.toString());
}

/** Au retour de Strava : échange le code, puis nettoie l'adresse. */
export async function finishStravaLogin(): Promise<{ ok: boolean; message?: string } | null> {
  const params = new URLSearchParams(location.search);
  if (params.get('state') !== 'bikecake') return null;
  const code = params.get('code');
  const error = params.get('error');
  history.replaceState(null, '', redirectUri());
  if (error || !code) return { ok: false, message: error === 'access_denied' ? 'autorisation refusée sur Strava' : 'retour de Strava sans code' };
  if (!(params.get('scope') ?? '').includes('activity:write')) {
    return { ok: false, message: 'il faut cocher « Envoyer vos activités » sur la page Strava' };
  }
  const res = await fetch('/api/strava/token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) return { ok: false, message: body.message ?? `échange refusé (${res.status})` };
  saveTokens(body);
  return { ok: true };
}

async function validToken(): Promise<string> {
  const t = loadTokens();
  if (!t) throw new Error('Strava n’est pas connecté');
  if (t.expires_at - 120 > Date.now() / 1000) return t.access_token;
  const res = await fetch('/api/strava/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refresh_token: t.refresh_token }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    saveTokens(null);
    throw new Error('connexion Strava expirée : reconnectez Strava');
  }
  saveTokens({ ...t, ...body, athlete: body.athlete ?? t.athlete });
  return body.access_token;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Envoie la sortie et attend que Strava la traite. Renvoie l'identifiant de l'activité. */
export async function uploadRide(ride: Ride, onProgress?: (msg: string) => void): Promise<number> {
  const token = await validToken();
  const form = new FormData();
  form.set('file', new Blob([encodeFit(ride)], { type: 'application/octet-stream' }), fitFileName(ride));
  form.set('name', ride.name);
  form.set('external_id', `${ride.id}.fit`);
  form.set('description', 'Roulée avec BikeCake');
  onProgress?.('Envoi à Strava…');
  const res = await fetch('/api/strava/upload', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
  let up = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(up.error ?? up.message ?? `envoi refusé (${res.status})`);
  for (let i = 0; i < 20 && !up.activity_id && !up.error; i++) {
    onProgress?.('Strava traite la sortie…');
    await sleep(2000);
    const r = await fetch(`/api/strava/upload/${up.id}`, { headers: { authorization: `Bearer ${token}` } });
    up = await r.json().catch(() => ({}));
  }
  if (up.error) {
    const dup = /duplicate/i.test(up.error);
    throw new Error(dup ? 'cette sortie est déjà sur Strava' : `Strava : ${up.error}`);
  }
  if (!up.activity_id) throw new Error('Strava traite encore la sortie ; vérifiez dans quelques minutes');
  return up.activity_id as number;
}
