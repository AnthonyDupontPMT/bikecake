// Entraînements personnels (importés ou créés) et FTP, dans le navigateur.

import type { Workout } from './model';

const LIB = 'bikecake.workouts.v1';
const FTP = 'bikecake.ftp.v1';

export function loadCustom(): Workout[] {
  try {
    const v = JSON.parse(localStorage.getItem(LIB) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function saveCustom(list: Workout[]): void {
  try {
    localStorage.setItem(LIB, JSON.stringify(list));
  } catch {
    /* plein ou indisponible */
  }
}

export function loadFtp(): number {
  try {
    const v = Number(localStorage.getItem(FTP));
    return v >= 50 && v <= 600 ? v : 200;
  } catch {
    return 200;
  }
}

export function saveFtp(v: number): void {
  try {
    localStorage.setItem(FTP, String(v));
  } catch {
    /* indisponible */
  }
}
