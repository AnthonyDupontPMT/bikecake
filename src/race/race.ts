// Une course : départ, positions en direct, arrivée, résultats.

import type { Category } from './categories';
import { categoryFor } from './categories';

export interface Entrant {
  id: string;
  name: string;
  color: string;
  /** Distance parcourue depuis le départ (m). */
  d: number;
  v: number;
  isMe?: boolean;
  isBot?: boolean;
  finishedAt?: number;
  avgW?: number;
  wkg?: number;
}

export interface Standing extends Entrant {
  position: number;
  /** Écart estimé avec le premier (s) ; 0 pour lui. */
  gapS: number;
  timeS?: number;
}

export interface RaceResult {
  position: number;
  id: string;
  name: string;
  color: string;
  timeS: number;
  avgW?: number;
  wkg?: number;
  category: Category['id'];
  isMe?: boolean;
  isBot?: boolean;
}

export interface RaceRecord {
  id: string;
  name: string;
  routeId: string;
  routeName: string;
  laps: number;
  distanceM: number;
  startAt: number;
  kind: 'solo' | 'online';
  results: RaceResult[];
}

/** Classement en direct : les arrivés par temps, puis les autres par distance ; écarts en secondes. */
export function standings(entrants: Entrant[], startAt: number): Standing[] {
  const done = entrants.filter((e) => e.finishedAt !== undefined).sort((a, b) => a.finishedAt! - b.finishedAt!);
  const racing = entrants.filter((e) => e.finishedAt === undefined).sort((a, b) => b.d - a.d);
  const leader = done[0] ?? racing[0];
  const out: Standing[] = [];
  [...done, ...racing].forEach((e, i) => {
    let gapS = 0;
    if (e.finishedAt !== undefined) gapS = (e.finishedAt - leader.finishedAt!) / 1000;
    else if (leader.finishedAt !== undefined) gapS = Math.max(0, (leader.d - e.d) / Math.max(3, e.v)) + (Date.now() - leader.finishedAt) / 1000;
    else gapS = (leader.d - e.d) / Math.max(3, e.v || leader.v);
    out.push({ ...e, position: i + 1, gapS: Math.max(0, gapS), timeS: e.finishedAt !== undefined ? (e.finishedAt - startAt) / 1000 : undefined });
  });
  return out;
}

/** Résultats définitifs : seuls les arrivés sont classés. */
export function results(entrants: Entrant[], startAt: number): RaceResult[] {
  return standings(entrants, startAt)
    .filter((s) => s.timeS !== undefined)
    .map((s, i) => ({
      position: i + 1,
      id: s.id,
      name: s.name,
      color: s.color,
      timeS: Math.round(s.timeS! * 10) / 10,
      avgW: s.avgW,
      wkg: s.wkg,
      category: categoryFor(s.wkg ?? 0).id,
      isMe: s.isMe,
      isBot: s.isBot,
    }));
}

/** Prochaine course programmée sur une route ouverte : toutes les 30 min, à h:00 et h:30. */
export function nextScheduledStart(now: number, everyMin = 30): number {
  const step = everyMin * 60_000;
  return Math.ceil((now + 5_000) / step) * step;
}

const KEY = 'bikecake.races.v1';
export function loadRaces(): RaceRecord[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
export function saveRace(r: RaceRecord): RaceRecord[] {
  const list = [r, ...loadRaces().filter((x) => x.id !== r.id)].slice(0, 30);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* plein */
  }
  return list;
}
