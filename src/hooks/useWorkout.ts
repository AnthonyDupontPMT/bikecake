import { useCallback, useEffect, useRef, useState } from 'react';
import { BUILT_IN, type Workout } from '../workout/model';
import { WorkoutPlayer, ftpFromRamp } from '../workout/player';
import { loadCustom, loadFtp, saveCustom, saveFtp } from '../workout/library';

const TICK_MS = 250;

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
      if (p.state === 'done') finish(true);
      else setTick((t) => (t + 1) % 1e9);
    }, TICK_MS);
    return () => clearInterval(id);
  }, [finish]);

  const start = useCallback((w: Workout) => {
    player.current = new WorkoutPlayer(w, loadFtp());
    setResult(null);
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
    setIntensity,
  };
}
