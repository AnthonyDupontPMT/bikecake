import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_RIDER, stepSpeed } from '../ble/physics';
import { Recorder, type Ride } from '../ride/recorder';
import { loadCurrentRide, loadRides, saveCurrentRide, saveRide, deleteRide as removeRide } from '../ride/rides';
import { elevationAt, gradeAt, type Route } from '../ride/route';
import type { Metrics } from '../ble/types';

const TICK_MS = 250;
const STALE_MS = 3000;
const AUTOSAVE_MS = 10_000;
const BIKE_KG = 9;
const WEIGHT_KEY = 'bikecake.weight.v1';

export interface RideLive {
  speedMs: number;
  /** Distance virtuelle totale depuis l'ouverture de l'app (m). */
  distanceM: number;
  routeGradePct: number;
  elevationM: number;
}

interface Inputs {
  metrics: Metrics;
  metricsAt?: number;
  hrAt?: number;
  /** Pente de la route utilisée par la physique (Libre 0, Pente : réglée, Parcours : profil). */
  roadGradePct: number;
  routeActive: boolean;
  route: Route;
  /** Aspiration : facteur appliqué à la traînée (1 = aucun abri). */
  cdaFactor?: number;
}

function loadWeight(): number {
  try {
    const w = Number(localStorage.getItem(WEIGHT_KEY));
    return w >= 30 && w <= 200 ? w : 75;
  } catch {
    return 75;
  }
}

/** Moteur de ride (vitesse virtuelle depuis la puissance) + enregistrement de la sortie. */
export function useRide(inp: Inputs) {
  const route: Route = inp.route;
  const [weightKg, setWeightState] = useState(loadWeight);
  const [live, setLive] = useState<RideLive>({ speedMs: 0, distanceM: 0, routeGradePct: gradeAt(route, 0), elevationM: elevationAt(route, 0) });
  const [state, setState] = useState<Recorder['state']>('idle');
  const [current, setCurrent] = useState<Ride | null>(null);
  const [rides, setRides] = useState<Ride[]>(loadRides);
  const [interrupted, setInterrupted] = useState<Ride | null>(() => loadCurrentRide());
  const [finished, setFinished] = useState<Ride | null>(null);

  const rec = useRef(new Recorder());
  const eng = useRef({ v: 0, d: 0 });
  const inpRef = useRef(inp);
  inpRef.current = inp;
  const weightRef = useRef(weightKg);
  weightRef.current = weightKg;
  const lastSave = useRef(0);

  const setWeight = (kg: number) => {
    const w = Math.min(200, Math.max(30, Math.round(kg)));
    setWeightState(w);
    try {
      localStorage.setItem(WEIGHT_KEY, String(w));
    } catch {
      /* stockage indisponible */
    }
  };

  useEffect(() => {
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      // Écran en veille ou app en arrière-plan : le navigateur ralentit les minuteries. On rattrape tout le
      // temps écoulé (jusqu'à 30 s) par petits pas, au lieu d'en perdre : sinon le cycliste « recule » par
      // rapport aux autres en ligne.
      const elapsed = Math.min(30, Math.max(0, (now - last) / 1000));
      last = now;
      const i = inpRef.current;
      const fresh = i.metricsAt !== undefined && now - i.metricsAt < STALE_MS;
      const power = fresh ? i.metrics.powerW ?? 0 : 0;
      const e = eng.current;
      const params = { ...DEFAULT_RIDER, cda: DEFAULT_RIDER.cda * (i.cdaFactor ?? 1), massKg: weightRef.current + BIKE_KG };
      for (let t = 0; t < elapsed - 1e-6; t += 0.25) {
        const h = Math.min(0.25, elapsed - t);
        // Sur une route (mode Parcours, sortie en ligne, course), la vitesse suit toujours la pente de la route,
        // même en ERG : sinon un cycliste « monte » une côte comme sur le plat.
        const grade = i.routeActive ? gradeAt(route, e.d) : i.roadGradePct;
        e.v = stepSpeed(e.v, power, grade, h, params);
        e.d += e.v * h;
      }
      const hrFresh = i.hrAt !== undefined ? now - i.hrAt < STALE_MS : fresh;
      const r = rec.current;
      if (r.add({
        t: now,
        powerW: fresh ? i.metrics.powerW : undefined,
        cadenceRpm: fresh ? i.metrics.cadenceRpm : undefined,
        heartRateBpm: hrFresh ? i.metrics.heartRateBpm : undefined,
        speedMs: e.v,
        engineDistanceM: e.d,
        altitudeM: i.routeActive ? elevationAt(route, e.d) : undefined,
      })) {
        setCurrent(r.ride ? { ...r.ride } : null);
        if (now - lastSave.current > AUTOSAVE_MS && r.ride) {
          lastSave.current = now;
          saveCurrentRide(r.ride);
        }
      }
      setLive({ speedMs: e.v, distanceM: e.d, routeGradePct: gradeAt(route, e.d), elevationM: elevationAt(route, e.d) });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [route]);

  // Développement seulement (absent de la version en ligne) : place le cycliste à une distance donnée.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as { __bikecakeTeleport?: (d: number, v?: number) => void };
    w.__bikecakeTeleport = (d: number, v?: number) => {
      eng.current.d = d;
      if (v !== undefined) eng.current.v = v;
    };
  }, []);

  /** Place le cycliste à une distance du parcours (mode vitrine). */
  const jumpTo = useCallback((d: number) => {
    eng.current.d = d;
  }, []);

  /** Ramène le cycliste au départ (changement de route). */
  const resetDistance = useCallback(() => {
    eng.current.d = 0;
    setLive((l) => ({ ...l, distanceM: 0, routeGradePct: gradeAt(inpRef.current.route, 0), elevationM: elevationAt(inpRef.current.route, 0) }));
  }, []);

  const sync = () => {
    setState(rec.current.state);
    setCurrent(rec.current.ride ? { ...rec.current.ride } : null);
  };

  const start = useCallback((name?: string) => {
    rec.current.start(Date.now(), eng.current.d, inpRef.current.routeActive ? route.id : undefined, name);
    lastSave.current = Date.now();
    saveCurrentRide(rec.current.ride);
    setFinished(null);
    sync();
  }, [route]);

  const pause = useCallback(() => {
    rec.current.pause();
    if (rec.current.ride) saveCurrentRide(rec.current.ride);
    sync();
  }, []);

  const resume = useCallback(() => {
    rec.current.resume(eng.current.d);
    sync();
  }, []);

  /** Termine la sortie : l'enregistre si elle contient au moins 10 s. */
  const stop = useCallback((): Ride | null => {
    const ride = rec.current.stop();
    saveCurrentRide(null);
    sync();
    if (!ride || ride.samples.length < 10) return null;
    setRides(saveRide(ride));
    setFinished(ride);
    return ride;
  }, []);

  const discard = useCallback(() => {
    rec.current.stop();
    saveCurrentRide(null);
    sync();
  }, []);

  /** Reprend une sortie interrompue (rechargement, plantage). */
  const restoreInterrupted = useCallback(() => {
    if (!interrupted) return;
    rec.current.restore(interrupted, eng.current.d);
    setInterrupted(null);
    sync();
  }, [interrupted]);

  const finishInterrupted = useCallback(() => {
    if (!interrupted) return;
    if (interrupted.samples.length >= 10) {
      setRides(saveRide(interrupted));
      setFinished(interrupted);
    }
    saveCurrentRide(null);
    setInterrupted(null);
  }, [interrupted]);

  const updateRide = useCallback((ride: Ride) => {
    setRides(saveRide(ride));
    setFinished((f) => (f?.id === ride.id ? ride : f));
  }, []);

  const deleteRide = useCallback((id: string) => {
    setRides(removeRide(id));
    setFinished((f) => (f?.id === id ? null : f));
  }, []);

  return {
    route,
    live,
    state,
    current,
    rides,
    finished,
    interrupted,
    weightKg,
    setWeight,
    start,
    pause,
    resume,
    stop,
    discard,
    restoreInterrupted,
    finishInterrupted,
    updateRide,
    deleteRide,
    closeSummary: () => setFinished(null),
    resetDistance,
    jumpTo,
  };
}
