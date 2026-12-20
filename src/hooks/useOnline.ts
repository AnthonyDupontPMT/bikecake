import { useCallback, useEffect, useRef, useState } from 'react';
import { OnlineClient, type OnlineRace, type OnlineResult, type OnlineStatus, type Profile, type RemoteRider } from '../online/client';
import { COLORS } from '../../worker/roomCore';

const PROFILE = 'bikecake.profile.v1';

function loadProfile(): Profile {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE) ?? 'null');
    if (p?.id && p?.name) return p;
  } catch {
    /* rien */
  }
  const id = `c${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
  const p = { id, name: 'Cycliste', color: COLORS[Math.floor(Math.random() * COLORS.length)] };
  try {
    localStorage.setItem(PROFILE, JSON.stringify(p));
  } catch {
    /* indisponible */
  }
  return p;
}

export const groupRoom = (code: string) => `groupe-${code.toLowerCase()}`;
export const routeRoom = (routeId: string) => `route-${routeId}`;

export function newGroupCode(): string {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 5 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
}

export interface OnlineSession {
  kind: 'route' | 'group';
  code?: string;
  room: string;
}

/** Sortie en ligne : profil, connexion, autres cyclistes ; envoie sa position 2 fois par seconde. */
export function useOnline(inp: { routeId: string; distanceM: number; speedMs: number; powerW?: number; onWrongRoute?: (routeId: string, s: OnlineSession) => void }) {
  const [profile, setProfileState] = useState<Profile>(loadProfile);
  const [session, setSession] = useState<OnlineSession | null>(null);
  const [status, setStatus] = useState<{ status: OnlineStatus; message?: string }>({ status: 'off' });
  const [riders, setRiders] = useState<RemoteRider[]>([]);
  const [race, setRace] = useState<OnlineRace | null>(null);
  const [results, setResults] = useState<{ raceId: string; results: OnlineResult[] } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const client = useRef<OnlineClient | null>(null);
  const inpRef = useRef(inp);
  inpRef.current = inp;

  const setProfile = (p: Partial<Profile>) => {
    const next = { ...profile, ...p, name: (p.name ?? profile.name).slice(0, 20) };
    setProfileState(next);
    try {
      localStorage.setItem(PROFILE, JSON.stringify(next));
    } catch {
      /* indisponible */
    }
  };

  const leave = useCallback(() => {
    client.current?.disconnect();
    client.current = null;
    setSession(null);
    setRiders([]);
    setRace(null);
    setResults(null);
    setStatus({ status: 'off' });
  }, []);

  const join = useCallback((s: OnlineSession) => {
    client.current?.disconnect();
    const c = new OnlineClient(s.room, inpRef.current.routeId, loadProfile());
    c.on('status', setStatus);
    c.on('riders', setRiders);
    c.on('race', setRace);
    c.on('results', setResults);
    c.on('wrongRoute', (routeId) => inpRef.current.onWrongRoute?.(routeId, s));
    c.on('notice', (n) => {
      setNotice(n);
      setTimeout(() => setNotice(null), 8000);
    });
    client.current = c;
    setSession(s);
    c.connect();
  }, []);

  // Changement de route : une sortie « route ouverte » suit la route choisie.
  useEffect(() => {
    if (session?.kind === 'route' && session.room !== routeRoom(inp.routeId)) join({ kind: 'route', room: routeRoom(inp.routeId) });
  }, [inp.routeId, session, join]);

  // Position envoyée deux fois par seconde.
  useEffect(() => {
    const t = setInterval(() => {
      const i = inpRef.current;
      client.current?.sendState(i.distanceM, i.speedMs, i.powerW ?? 0);
    }, 500);
    return () => clearInterval(t);
  }, []);

  useEffect(() => () => client.current?.disconnect(), []);

  return {
    profile, setProfile, session, status, riders, join, leave, race, results, notice,
    clockOffset: () => client.current?.clockOffset ?? 0,
    announceRace: (laps: number, startAtLocal: number, name: string) => client.current?.announceRace(laps, startAtLocal, name),
    sendFinish: (raceId: string, timeS: number, distanceM: number, avgW?: number, wkg?: number) => client.current?.sendFinish(raceId, timeS, distanceM, avgW, wkg),
  };
}
