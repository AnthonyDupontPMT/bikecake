// Compte BikeCake (code par courriel) : connexion, et progression gardée d'un appareil à l'autre.
import { useCallback, useEffect, useRef, useState } from 'react';
import { apply, collect, merge, sameData, type SyncData } from './sync';

const KEY = 'bikecake.account.v1';
const PULLED = 'bikecake.accountPulled';

export interface AccountSession { token: string; email: string; id: string }

function loadSession(): AccountSession | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return s?.token && s?.email ? s : null;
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
  bad_email: 'Cette adresse courriel ne semble pas valide.',
  too_soon: 'Un code vient d’être envoyé : attends une minute avant d’en redemander un.',
  too_many: 'Trop de codes demandés : réessaie dans une heure.',
  mail_failed: 'Le courriel n’a pas pu partir. Réessaie dans un moment.',
  accounts_disabled: 'Les comptes ne sont pas encore ouverts.',
  bad_code: 'Le code a 6 chiffres.',
  wrong_code: 'Ce n’est pas le bon code.',
  expired: 'Ce code a expiré ou a déjà servi : demandes-en un nouveau.',
  network: 'Pas de connexion au serveur. Vérifie le réseau et réessaie.',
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
      const r = await call<{ data?: SyncData | null }>('/api/account', { token: s.token });
      if (r.status === 401) {
        signOutLocal();
        return false;
      }
      if (!r.ok) {
        setSyncError('Synchronisation en attente (hors ligne ?)');
        return false;
      }
      data = r.body.data ?? null;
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

  const start = useCallback(async (email: string): Promise<{ ok: boolean; error?: string; retryInS?: number }> => {
    const r = await call<{ error?: string; retryInS?: number }>('/api/auth/start', { method: 'POST', body: JSON.stringify({ email }) });
    if (r.ok) return { ok: true };
    return { ok: false, error: r.status === 0 ? 'network' : r.body.error ?? 'network', retryInS: r.body.retryInS };
  }, []);

  const verify = useCallback(async (email: string, code: string): Promise<{ ok: boolean; error?: string }> => {
    const r = await call<{ token?: string; account?: { id: string; email: string }; data?: SyncData | null; error?: string }>('/api/auth/verify', { method: 'POST', body: JSON.stringify({ email, code }) });
    if (!r.ok || !r.body.token || !r.body.account) return { ok: false, error: r.status === 0 ? 'network' : r.body.error ?? 'network' };
    const s = { token: r.body.token, email: r.body.account.email, id: r.body.account.id };
    storeSession(s);
    await pullMerge(s, r.body.data ?? null);
    setSession(s);
    return { ok: true };
  }, [pullMerge]);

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
    enabled, session, syncedAt, syncError, start, verify, signOut, remove,
    /** Envoie tout de suite (fin de sortie, garage…). */
    syncNow: useCallback(() => session && void push(session), [session, push]),
  };
}
