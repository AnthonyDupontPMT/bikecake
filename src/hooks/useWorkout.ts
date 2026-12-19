import { useCallback, useEffect, useRef, useState } from 'react';
import { BUILT_IN, type Workout } from '../workout/model';
import { WorkoutPlayer, ftpFromRamp } from '../workout/player';
import { loadCustom, loadFtp, saveCustom, saveFtp } from '../workout/library';

const TICK_MS = 250;
const CURRENT = 'bikecake.workout.current.v1';

interface SavedWorkout {
  workout: Workout;
  ftp: number;
  elapsedS: number;
  intensity: number;
  at: number;
}

function loadSaved(): SavedWorkout | null {
  try {
    const v = JSON.parse(localStorage.getItem(CURRENT) ?? 'null');
    return v?.workout?.blocks ? v : null;
  } catch {
    return null;
  }
}
function storeSaved(v: SavedWorkout | null) {
  try {
    if (v) localStorage.setItem(CURRENT, JSON.stringify(v));
    else localStorage.removeItem(CURRENT);
  } catch {
    /* indisponible */
  }
}

interface RideControls {
  state: 'idle' | 'recording' | 'paused';
  start: (name?: string) => void;
  pause: () => void;
  resume: () => void;
  stop: () => unknown;
}

export interface WorkoutResult {
  workout: Workout;
  completed: boolean;
  ftpEstimate?: number;
}

/** Séance en cours : avance avec le temps (seulement si le trainer envoie des données). */
export function useWorkout(inp: { powerW?: number; fresh: boolean; ride: RideControls; onComplete: (r: WorkoutResult) => void }) {
  const [ftp, setFtpState] = useState(loadFtp);
  const [custom, setCustom] = useState<Workout[]>(loadCustom);
  const [, setTick] = useState(0);
  const [result, setResult] = useState<WorkoutResult | null>(null);
  const [interrupted, setInterrupted] = useState<SavedWorkout | null>(loadSaved);
  const lastSave = useRef(0);
  const player = useRef<WorkoutPlayer | null>(null);
  const inpRef = useRef(inp);
  inpRef.current = inp;

  const setFtp = (v: number) => {
    const f = Math.min(600, Math.max(50, Math.round(v)));
    setFtpState(f);
    saveFtp(f);
  };

  const finish = useCallback((completed: boolean) => {
    const p = player.current;
    if (!p) return;
    player.current = null;
    storeSaved(null);
    const r: WorkoutResult = { workout: p.workout, completed };
    if (p.workout.ftpTest) {
      const est = ftpFromRamp(p.powerLog);
      if (est >= 50) r.ftpEstimate = est;
    }
    setResult(r);
    if (inpRef.current.ride.state !== 'idle') inpRef.current.ride.stop();
    inpRef.current.onComplete(r);
    setTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(1, (now - last) / 1000);
      last = now;
      const p = player.current;
      if (!p) return;
      const i = inpRef.current;
      // Sans données du trainer (coupure Bluetooth), la séance attend au lieu de filer.
      if (i.fresh) p.tick(dt, i.powerW);
      // Sauvegarde toutes les 5 s : après un plantage, la séance reprend où elle en était.
      if (now - lastSave.current > 5000 && p.state !== 'done') {
        lastSave.current = now;
        storeSaved({ workout: p.workout, ftp: p.ftp, elapsedS: p.elapsedS, intensity: p.intensity, at: now });
      }
      if (p.state === 'done') finish(true);
      else setTick((t) => (t + 1) % 1e9);
    }, TICK_MS);
    return () => clearInterval(id);
  }, [finish]);

  const start = useCallback((w: Workout) => {
    player.current = new WorkoutPlayer(w, loadFtp());
    setResult(null);
    setInterrupted(null);
    storeSaved({ workout: w, ftp: loadFtp(), elapsedS: 0, intensity: 1, at: Date.now() });
    const ride = inpRef.current.ride;
    if (ride.state === 'idle') ride.start(w.name);
    else if (ride.state === 'paused') ride.resume();
    setTick((t) => t + 1);
  }, []);

  const pause = useCallback(() => {
    player.current?.pause();
    if (inpRef.current.ride.state === 'recording') inpRef.current.ride.pause();
    setTick((t) => t + 1);
  }, []);

  const resume = useCallback(() => {
    player.current?.resume();
    if (inpRef.current.ride.state === 'paused') inpRef.current.ride.resume();
    setTick((t) => t + 1);
  }, []);

  const skip = useCallback(() => {
    player.current?.skip();
    if (player.current?.state === 'done') finish(true);
    setTick((t) => t + 1);
  }, [finish]);

  const setIntensity = useCallback((x: number) => {
    player.current?.setIntensity(x);
    setTick((t) => t + 1);
  }, []);

  /** Reprend la séance interrompue, en pause, là où elle en était. */
  const resumeInterrupted = useCallback(() => {
    const sv = loadSaved();
    if (!sv) return;
    const p = new WorkoutPlayer(sv.workout, sv.ftp);
    p.elapsedS = Math.min(sv.elapsedS, p.total - 1);
    p.setIntensity(sv.intensity);
    p.pause();
    player.current = p;
    setInterrupted(null);
    setTick((t) => t + 1);
  }, []);
  const dropInterrupted = useCallback(() => {
    storeSaved(null);
    setInterrupted(null);
  }, []);

  const addCustom = (w: Workout) => {
    const list = [w, ...custom.filter((c) => c.id !== w.id)];
    setCustom(list);
    saveCustom(list);
  };
  const removeCustom = (id: string) => {
    const list = custom.filter((c) => c.id !== id);
    setCustom(list);
    saveCustom(list);
  };

  return {
    ftp,
    setFtp,
    library: [...BUILT_IN, ...custom],
    custom,
    addCustom,
    removeCustom,
    player: player.current,
    result,
    clearResult: () => setResult(null),
    start,
    pause,
    resume,
    skip,
    stop: () => finish(false),
    interrupted,
    resumeInterrupted,
    dropInterrupted,
    setIntensity,
  };
}
