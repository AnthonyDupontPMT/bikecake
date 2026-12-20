import { useCallback, useEffect, useRef, useState } from 'react';
import { routeLength, type Route } from '../ride/route';
import { makeBots, stepBots, type Bot } from '../race/bots';
import { loadRaces, results as finalResults, saveRace, standings, type Entrant, type RaceRecord, type RaceResult, type Standing } from '../race/race';
import { categoryFor } from '../race/categories';
import type { OnlineRace, OnlineResult, RemoteRider } from '../online/client';
import { extrapolate } from '../online/client';

const TICK_MS = 250;
const SOLO_COUNTDOWN_MS = 10_000;

export interface RaceSession {
  id: string;
  name: string;
  kind: 'solo' | 'online';
  routeId: string;
  routeName: string;
  laps: number;
  distanceM: number;
  startAt: number;
  state: 'countdown' | 'running' | 'finished';
  bots: Bot[];
  myFinishAt?: number;
  workJ: number;
  movingS: number;
  lastD: number;
}

interface Inputs {
  route: Route;
  distanceM: number;
  speedMs: number;
  powerW?: number;
  fresh: boolean;
  weightKg: number;
  myId: string;
  myName: string;
  myColor: string;
  rideState: 'idle' | 'recording' | 'paused';
  rideStart: (name: string) => void;
  rideStop: () => unknown;
  resetDistance: () => void;
  onlineRiders: RemoteRider[];
  onlineRace: OnlineRace | null;
  onlineResults: { raceId: string; results: OnlineResult[] } | null;
  sendFinish: (raceId: string, timeS: number, distanceM: number, avgW?: number, wkg?: number) => void;
  onFinished: (r: RaceRecord) => void;
}

/** Course en cours : solo contre des cyclistes virtuels, ou en ligne (groupe, course programmée). */
export function useRace(inp: Inputs) {
  const [, setTick] = useState(0);
  const [history, setHistory] = useState<RaceRecord[]>(loadRaces);
  const [last, setLast] = useState<RaceRecord | null>(null);
  const [optOut, setOptOut] = useState<string | null>(null);
  const sess = useRef<RaceSession | null>(null);
  const inpRef = useRef(inp);
  inpRef.current = inp;
  const simT = useRef(0);

  const begin = useCallback((s: Omit<RaceSession, 'state' | 'workJ' | 'movingS' | 'lastD'>) => {
    sess.current = { ...s, state: 'countdown', workJ: 0, movingS: 0, lastD: 0 };
    setLast(null);
    setTick((t) => t + 1);
  }, []);

  /** Course solo contre `count` cyclistes virtuels autour de `wkg`. */
  const startSolo = useCallback((laps: number, wkg: number, count: number) => {
    const i = inpRef.current;
    const L = routeLength(i.route);
    begin({
      id: `solo-${Date.now()}`,
      name: `Course solo · ${i.route.name}`,
      kind: 'solo',
      routeId: i.route.id,
      routeName: i.route.name,
      laps,
      distanceM: laps * L,
      startAt: Date.now() + SOLO_COUNTDOWN_MS,
      bots: makeBots(count, wkg, Math.floor(Date.now() / 1000) % 97),
    });
  }, [begin]);

  // Course en ligne annoncée : on s'aligne automatiquement (sauf si on a dit non).
  useEffect(() => {
    const r = inp.onlineRace;
    const cur = sess.current;
    if (!r || r.id === optOut || r.routeId !== inp.route.id) return;
    if (cur && cur.id === r.id) return;
    if (cur && cur.state !== 'finished') return;
    if (Date.now() > r.startAt + 5_000) return; // déjà partie
    begin({ id: r.id, name: r.name, kind: 'online', routeId: r.routeId, routeName: inp.route.name, laps: r.laps, distanceM: r.laps * routeLength(inp.route), startAt: r.startAt, bots: [] });
  }, [inp.onlineRace, inp.route, optOut, begin]);

  const finish = useCallback((s: RaceSession) => {
    const i = inpRef.current;
    s.state = 'finished';
    const timeS = (s.myFinishAt! - s.startAt) / 1000;
    const avgW = s.movingS > 0 ? Math.round(s.workJ / s.movingS) : undefined;
    const wkg = avgW !== undefined ? Math.round((avgW / i.weightKg) * 100) / 100 : undefined;
    let res: RaceResult[];
    if (s.kind === 'solo') {
      // Les cyclistes virtuels encore en route finissent leur course (simulation accélérée).
      let now = Date.now();
      for (let k = 0; k < 20_000 && s.bots.some((b) => b.finishedAt === undefined); k++) {
        now += 500;
        simT.current += 0.5;
        stepBots(s.bots, i.route, 0.5, now, s.distanceM, [], simT.current);
      }
      const me: Entrant = { id: 'me', name: i.myName, color: i.myColor, d: s.distanceM, v: 0, isMe: true, finishedAt: s.myFinishAt, avgW, wkg };
      const bots: Entrant[] = s.bots.map((b) => ({ id: b.id, name: b.name, color: b.color, d: b.d, v: b.v, isBot: true, finishedAt: b.finishedAt, avgW: Math.round(b.workJ / Math.max(1, b.movingS)), wkg: b.wkg }));
      res = finalResults([me, ...bots], s.startAt);
    } else {
      i.sendFinish(s.id, timeS, s.distanceM, avgW, wkg);
      res = [{ position: 1, id: 'me', name: i.myName, color: i.myColor, timeS: Math.round(timeS * 10) / 10, avgW, wkg, category: categoryFor(wkg ?? 0).id, isMe: true }];
    }
    const rec: RaceRecord = { id: s.id, name: s.name, routeId: s.routeId, routeName: s.routeName, laps: s.laps, distanceM: s.distanceM, startAt: s.startAt, kind: s.kind, results: res };
    setHistory(saveRace(rec));
    setLast(rec);
    if (i.rideState !== 'idle') i.rideStop();
    i.onFinished(rec);
  }, []);

  // Résultats du serveur (course en ligne) : remplacent le classement provisoire.
  useEffect(() => {
    const r = inp.onlineResults;
    if (!r) return;
    const rec = history.find((h) => h.id === r.raceId) ?? (last?.id === r.raceId ? last : null);
    if (!rec) return;
    const res: RaceResult[] = r.results.map((x, k) => ({ ...x, position: k + 1, category: categoryFor(x.wkg ?? 0).id, isMe: x.id === inp.myId }));
    const updated = { ...rec, results: res };
    setHistory(saveRace(updated));
    setLast((l) => (l?.id === updated.id ? updated : l));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inp.onlineResults]);

  useEffect(() => {
    let lastT = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(1, (now - lastT) / 1000);
      lastT = now;
      const s = sess.current;
      if (!s || s.state === 'finished') return;
      const i = inpRef.current;
      if (s.state === 'countdown') {
        // Dans le sas : on reste sur la ligne de départ.
        i.resetDistance();
        if (now >= s.startAt) {
          if (i.rideState !== 'idle') i.rideStop();
          i.resetDistance();
          s.state = 'running';
          s.lastD = 0;
          // L'enregistrement démarre au coup de pistolet (au prochain tour de boucle, distance remise à 0).
          setTimeout(() => inpRef.current.rideStart(s.name), 0);
        }
        setTick((t) => t + 1);
        return;
      }
      // Course
      simT.current += dt;
      const myD = i.distanceM;
      if (i.fresh && i.powerW !== undefined) {
        s.workJ += i.powerW * dt;
        s.movingS += dt;
      }
      if (s.bots.length) stepBots(s.bots, i.route, dt, now, s.distanceM, [{ id: 'me', name: i.myName, d: myD }, ...i.onlineRiders.map((r) => ({ id: r.id, name: r.name, d: extrapolate(r, now) }))], simT.current);
      if (myD >= s.distanceM && s.myFinishAt === undefined) {
        const f = (s.distanceM - s.lastD) / Math.max(0.001, myD - s.lastD);
        s.myFinishAt = now - dt * 1000 * (1 - Math.min(1, Math.max(0, f)));
        finish(s);
      }
      s.lastD = myD;
      setTick((t) => t + 1);
    }, TICK_MS);
    return () => clearInterval(id);
  }, [finish]);

  const abandon = useCallback(() => {
    const s = sess.current;
    if (!s) return;
    if (s.kind === 'online') setOptOut(s.id);
    sess.current = null;
    setTick((t) => t + 1);
  }, []);

  const s = sess.current;
  const now = Date.now();
  let live: Standing[] = [];
  if (s && s.state === 'running') {
    const entrants: Entrant[] = [
      { id: 'me', name: inp.myName, color: inp.myColor, d: Math.min(inp.distanceM, s.distanceM), v: inp.speedMs, isMe: true },
      ...s.bots.map((b) => ({ id: b.id, name: b.name, color: b.color, d: b.d, v: b.v, isBot: true, finishedAt: b.finishedAt })),
      ...(s.kind === 'online' ? inp.onlineRiders.map((r) => ({ id: r.id, name: r.name, color: r.color, d: Math.min(extrapolate(r, now), s.distanceM), v: r.v })) : []),
    ];
    live = standings(entrants, s.startAt);
  }

  return {
    session: s && s.state !== 'finished' ? s : null,
    live,
    last,
    history,
    startSolo,
    abandon,
    clearLast: () => setLast(null),
    optOut,
    setOptOut,
  };
}
