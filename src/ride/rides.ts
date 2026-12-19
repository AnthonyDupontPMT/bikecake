// Historique des sorties et sortie en cours (sauvegarde anti-plantage), dans le navigateur.

import type { Ride } from './recorder';

const HISTORY = 'bikecake.rides.v1';
const CURRENT = 'bikecake.ride.current.v1';
const MAX_RIDES = 30;

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // plein ou indisponible
  }
}

export const loadRides = (): Ride[] => read<Ride[]>(HISTORY, []);

/** Ajoute ou remplace une sortie ; garde les 30 plus récentes. */
export function saveRide(ride: Ride): Ride[] {
  let rides = [ride, ...loadRides().filter((r) => r.id !== ride.id)].slice(0, MAX_RIDES);
  // Si le stockage est plein, on retire les plus anciennes jusqu'à ce que ça passe.
  while (!write(HISTORY, rides) && rides.length > 1) rides = rides.slice(0, -1);
  return rides;
}

export function deleteRide(id: string): Ride[] {
  const rides = loadRides().filter((r) => r.id !== id);
  write(HISTORY, rides);
  return rides;
}

export const loadCurrentRide = (): Ride | null => read<Ride | null>(CURRENT, null);
export const saveCurrentRide = (ride: Ride | null) => write(CURRENT, ride);
