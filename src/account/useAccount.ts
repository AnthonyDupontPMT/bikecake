// Compte BikeCake (clé d'accès : Face ID, Touch ID… ; ou code de liaison) : connexion, et progression gardée
// d'un appareil à l'autre. Ni mot de passe, ni courriel.
import { useCallback, useEffect, useRef, useState } from 'react';
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { apply, collect, merge, sameData, type SyncData } from './sync';

const KEY = 'bikecake.account.v1';
const PULLED = 'bikecake.accountPulled';

export interface AccountSession { token: string; id: string; created?: number; name?: string }

function loadSession(): AccountSession | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return s?.token && s?.id ? s : null;
  } catch {
    return null;
  }
}
function storeSession(s: AccountSession | null) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    /* indisponible */
  }
}

async function call<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<{ ok: boolean; status: number; body: T }> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (init.token) headers.authorization = `Bearer ${init.token}`;
  try {
    const res = await fetch(path, { ...init, headers });
    const body = (await res.json().catch(() => ({}))) as T;
    return { ok: res.ok, status: res.status, body };
  } catch {
    return { ok: false, status: 0, body: {} as T };
  }
}

export const ERRORS: Record<string, string> = {
  cancelled: 'Opération annulée.',
  unknown_key: 'Cette clé d’accès ne correspond à aucun compte BikeCake (compte supprimé ?).',
  not_verified: 'La clé d’accès n’a pas pu être vérifiée. Réessaie.',
  already_registered: 'Cette clé d’accès est déjà liée à un compte : utilise « Me connecter ».',
  expired: 'C’était trop long : réessaie.',
  bad_link: 'Ce code de liaison n’est pas valable (faute de frappe, déjà utilisé ou plus de 10 minutes).',
  too_many: 'Trop d’essais : réessaie dans une heure.',
  bad_origin: 'Cette page n’est pas sur le domaine de BikeCake.',
  accounts_disabled: 'Les comptes ne sont pas encore ouverts.',
  unsupported: 'Ce navigateur ne gère pas les clés d’accès : utilise un code de liaison.',
  name_taken: 'Ce nom est déjà pris : choisis-en un autre.',
  bad_name: 'Le nom a de 2 à 20 caractères : lettres, chiffres, espace, - _ . ’',
  network: 'Pas de connexion au serveur. Vérifie le réseau et réessaie.',
};

type SessionBody = { token?: string; account?: { id: string; created?: number; name?: string }; data?: SyncData | null; error?: string };
type Result = { ok: boolean; error?: string };
const fromException = (e: unknown): string => {
  const n = (e as { name?: string })?.name;
  return n === 'NotAllowedError' || n === 'AbortError' ? 'cancelled' : n === 'InvalidStateError' ? 'already_registered' : 'not_verified';
};

/**
 * Connexion et synchronisation.
 * À la connexion (et à l'ouverture de l'app), la progression du compte et celle de l'appareil sont fusionnées ;
 * si l'appareil change, la page se recharge une fois pour tout reprendre. Ensuite, chaque minute (et quand on
 * quitte l'app), ce qui a changé est envoyé au compte. Jamais de rechargement pendant une sortie.
 */
export function useAccount(opts: { busy: () => boolean }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [session, setSession] = useState<AccountSession | null>(loadSession);
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const pushed = useRef<string>('');
  const busyRef = useRef(opts.busy);
  busyRef.current = opts.busy;

  useEffect(() => {
    void call<{ enabled?: boolean }>('/api/auth/config').then((r) => setEnabled(r.ok && !!r.body.enabled));
  }, []);

  const signOutLocal = useCallback(() => {
    storeSession(null);
    setSession(null);
    setSyncedAt(null);
  }, []);

  const push = useCallback(async (s: AccountSession) => {
    const data = collect();
    const text = JSON.stringify(data);
    if (text === pushed.current) return;
    const r = await call<{ updated?: number }>('/api/account', { method: 'PUT', token: s.token, body: JSON.stringify({ data }) });
    if (r.status === 401) return signOutLocal();
    if (!r.ok) return setSyncError('Synchronisation en attente (hors ligne ?)');
    pushed.current = text;
    setSyncError(null);
    setSyncedAt(Date.now());
  }, [signOutLocal]);

  /** Fusionne la progression du compte avec celle de l'appareil ; renvoie true si la page va se recharger. */
  const pullMerge = useCallback(async (s: AccountSession, server?: SyncData | null): Promise<boolean> => {
    let data = server;
    if (data === undefined) {
      const r = await call<{ data?: SyncData | null; account?: { name?: string } }>('/api/account', { token: s.token });
      if (r.status === 401) {
        signOutLocal();
        return false;
      }
      if (!r.ok) {
        setSyncError('Synchronisation en attente (hors ligne ?)');
        return false;
      }
      data = r.body.data ?? null;
      // Le nom du compte a pu changer ailleurs
      const name = r.body.account?.name;
      if (name !== s.name) {
        const next = { ...s, name };
        storeSession(next);
        setSession((cur) => (cur && cur.token === s.token ? next : cur));
      }
    }
    const local = collect();
    const merged = merge(data, local);
    if (!data || !sameData(merged, data)) {
      const r = await call('/api/account', { method: 'PUT', token: s.token, body: JSON.stringify({ data: merged }) });
      if (!r.ok) setSyncError('Synchronisation en attente (hors ligne ?)');
    }
    pushed.current = JSON.stringify(merged);
    setSyncedAt(Date.now());
    if (!sameData(merged, local) && !busyRef.current()) {
      apply(merged);
      // Un seul rechargement par minute au plus : jamais de boucle
      try {
        const last = Number(sessionStorage.getItem(PULLED)) || 0;
        if (Date.now() - last < 60_000) return false;
        sessionStorage.setItem(PULLED, String(Date.now()));
      } catch {
        return false;
      }
      location.reload();
      return true;
    }
    return false;
  }, [signOutLocal]);

  // Ouverture de l'app avec un compte : on reprend ce qui a changé ailleurs, puis envoi régulier
  useEffect(() => {
    if (!session) return;
    void pullMerge(session);
    const t = setInterval(() => void push(session), 60_000);
    const hide = () => document.visibilityState === 'hidden' && void push(session);
    document.addEventListener('visibilitychange', hide);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [session?.token]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Session reçue du serveur : on la garde, puis on fusionne les progressions. */
  const opened = useCallback(async (r: { ok: boolean; status: number; body: SessionBody }): Promise<Result> => {
    if (!r.ok || !r.body.token || !r.body.account) return { ok: false, error: r.status === 0 ? 'network' : r.body.error ?? 'network' };
    const s = { token: r.body.token, id: r.body.account.id, created: r.body.account.created, name: r.body.account.name };
    storeSession(s);
    await pullMerge(s, r.body.data ?? null);
    setSession(s);
    return { ok: true };
  }, [pullMerge]);

  /** Crée un compte (ou, connecté, ajoute une clé d'accès de cet appareil au compte). */
  const createKey = useCallback(async (name: string): Promise<Result> => {
    const o = await call<{ challengeId?: string; options?: Parameters<typeof startRegistration>[0]['optionsJSON']; error?: string }>(
      '/api/auth/register/options', { method: 'POST', token: session?.token, body: JSON.stringify({ name }) });
    if (!o.ok || !o.body.options) return { ok: false, error: o.status === 0 ? 'network' : o.body.error ?? 'network' };
    let response;
    try {
      response = await startRegistration({ optionsJSON: o.body.options });
    } catch (e) {
      return { ok: false, error: fromException(e) };
    }
    const r = await call<SessionBody>('/api/auth/register/verify', { method: 'POST', body: JSON.stringify({ challengeId: o.body.challengeId, response }) });
    if (session) return r.ok ? { ok: true } : { ok: false, error: r.body.error ?? 'network' };
    return opened(r);
  }, [session, opened]);

  /** Connexion avec une clé d'accès déjà créée (sur cet appareil, synchronisée, ou par le téléphone à côté). */
  const signIn = useCallback(async (): Promise<Result> => {
    const o = await call<{ challengeId?: string; options?: Parameters<typeof startAuthentication>[0]['optionsJSON']; error?: string }>('/api/auth/login/options', { method: 'POST', body: '{}' });
    if (!o.ok || !o.body.options) return { ok: false, error: o.status === 0 ? 'network' : o.body.error ?? 'network' };
    let response;
    try {
      response = await startAuthentication({ optionsJSON: o.body.options });
    } catch (e) {
      return { ok: false, error: fromException(e) };
    }
    return opened(await call<SessionBody>('/api/auth/login/verify', { method: 'POST', body: JSON.stringify({ challengeId: o.body.challengeId, response }) }));
  }, [opened]);

  /** Ce nom est-il libre ? (ou déjà le mien) */
  const checkName = useCallback(async (name: string): Promise<{ ok: boolean; available?: boolean; name?: string; error?: string }> => {
    const r = await call<{ available?: boolean; name?: string; error?: string }>('/api/auth/name', { method: 'POST', token: session?.token, body: JSON.stringify({ name }) });
    if (!r.ok) return { ok: false, error: r.status === 0 ? 'network' : r.body.error ?? 'network' };
    return { ok: true, available: !!r.body.available, name: r.body.name };
  }, [session]);

  /** Change le nom du compte (il doit être libre). */
  const rename = useCallback(async (name: string): Promise<Result> => {
    if (!session) return { ok: false, error: 'network' };
    const r = await call<{ account?: { name?: string }; error?: string }>('/api/account/name', { method: 'POST', token: session.token, body: JSON.stringify({ name }) });
    if (!r.ok || !r.body.account) return { ok: false, error: r.status === 0 ? 'network' : r.body.error ?? 'network' };
    const next = { ...session, name: r.body.account.name };
    storeSession(next);
    setSession(next);
    return { ok: true };
  }, [session]);

  /** Code de liaison pour relier un autre appareil (connecté seulement). */
  const linkCode = useCallback(async (): Promise<{ code: string; expires: number } | null> => {
    if (!session) return null;
    const r = await call<{ code?: string; expires?: number }>('/api/auth/link', { method: 'POST', token: session.token, body: '{}' });
    return r.ok && r.body.code ? { code: r.body.code, expires: r.body.expires ?? Date.now() + 600_000 } : null;
  }, [session]);

  /** Relie cet appareil avec un code affiché par un appareil connecté. */
  const joinWithCode = useCallback(async (code: string): Promise<Result> =>
    opened(await call<SessionBody>('/api/auth/link/use', { method: 'POST', body: JSON.stringify({ code }) })), [opened]);

  const signOut = useCallback(async () => {
    if (session) {
      await push(session);
      await call('/api/auth/logout', { method: 'POST', token: session.token });
    }
    signOutLocal();
  }, [session, push, signOutLocal]);

  const remove = useCallback(async (): Promise<boolean> => {
    if (!session) return false;
    const r = await call('/api/account', { method: 'DELETE', token: session.token });
    if (!r.ok && r.status !== 401) return false;
    signOutLocal();
    return true;
  }, [session, signOutLocal]);

  return {
    enabled, session, syncedAt, syncError, signOut, remove, createKey, signIn, linkCode, joinWithCode, checkName, rename,
    /** Clés d'accès possibles sur ce navigateur (pas dans Bluefy, par exemple). */
    passkeys: typeof window !== 'undefined' && browserSupportsWebAuthn(),
    /** Envoie tout de suite (fin de sortie, garage…). */
    syncNow: useCallback(() => session && void push(session), [session, push]),
  };
}
