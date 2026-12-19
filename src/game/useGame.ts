import { useCallback, useEffect, useRef, useState } from 'react';
import { ACHIEVEMENTS, KJ_PER_SLICE, KJ_PER_XP, type Achievement } from './achievements';
import type { ConnState, Metrics, Target, TrainerSource } from '../ble/types';

const STORE_KEY = 'bikecake.game.v1';

interface Saved {
  unlocked: Record<string, number>; // id -> date de déblocage
  workKj: number; // travail cumulé sur un vrai trainer
  rideS: number; // temps de pédalage cumulé sur un vrai trainer
}

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) ?? '');
    if (s && typeof s === 'object') return { unlocked: s.unlocked ?? {}, workKj: +s.workKj || 0, rideS: +s.rideS || 0 };
  } catch {
    /* rien d'enregistré, ou stockage indisponible */
  }
  return { unlocked: {}, workKj: 0, rideS: 0 };
}

export interface GameInputs {
  trainerState: ConnState;
  source?: TrainerSource;
  hrState: ConnState;
  metrics: Metrics;
  metricsAt?: number;
  target: Target;
}

/** Suit la sortie et débloque les succès. Le travail en mode démo ne compte pas. */
export function useGame(inp: GameInputs) {
  const [saved, setSaved] = useState<Saved>(load);
  const [toasts, setToasts] = useState<Achievement[]>([]);
  const prevState = useRef<ConnState>('disconnected');
  const ergOkSince = useRef<number | null>(null);
  const lastAt = useRef<number | undefined>();

  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(saved));
    } catch {
      /* stockage indisponible : la progression ne survivra pas au rechargement */
    }
  }, [saved]);

  const unlockedRef = useRef(saved.unlocked);
  unlockedRef.current = saved.unlocked;
  const unlock = useCallback((id: string) => {
    if (unlockedRef.current[id]) return;
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    if (!a) return;
    unlockedRef.current = { ...unlockedRef.current, [id]: Date.now() };
    setToasts((t) => [...t, a]);
    setSaved((s) => (s.unlocked[id] ? s : { ...s, unlocked: { ...s.unlocked, [id]: Date.now() } }));
  }, []);

  const real = inp.source === 'ftms' || inp.source === 'cps';

  // Connexions
  useEffect(() => {
    const prev = prevState.current;
    prevState.current = inp.trainerState;
    if (inp.trainerState !== 'connected') return;
    if (inp.source === 'demo') unlock('rehearsal');
    if (real) unlock('first-contact');
    if (real && prev === 'reconnecting') unlock('phoenix');
  }, [inp.trainerState, inp.source, real, unlock]);

  useEffect(() => {
    if (inp.hrState === 'connected') unlock('heart');
  }, [inp.hrState, unlock]);

  // Chaque nouvel échantillon du trainer : travail, temps, cadence, ERG tenu.
  useEffect(() => {
    const at = inp.metricsAt;
    if (!at || at === lastAt.current) return;
    const dt = lastAt.current ? Math.min(2, (at - lastAt.current) / 1000) : 0;
    lastAt.current = at;
    const { powerW = 0, cadenceRpm = 0, speedKmh = 0 } = inp.metrics;
    if (real) {
      // Le D100 ne fournit pas la cadence : la puissance ou la vitesse suffisent.
      if (cadenceRpm > 0 || powerW > 0 || speedKmh > 0) unlock('first-turns');
      if (powerW > 0 && dt > 0) {
        setSaved((s) => ({ ...s, workKj: s.workKj + (powerW * dt) / 1000, rideS: s.rideS + dt }));
      }
    }
    if (inp.target.kind === 'erg' && real && inp.target.watts > 0) {
      const ok = Math.abs(powerW - inp.target.watts) <= inp.target.watts * 0.05;
      if (!ok) ergOkSince.current = null;
      else if (ergOkSince.current === null) ergOkSince.current = at;
      else if (at - ergOkSince.current >= 30_000) unlock('metronome');
    } else {
      ergOkSince.current = null;
    }
  }, [inp.metricsAt, inp.metrics, inp.target, real, unlock]);

  useEffect(() => {
    if (saved.rideS >= 600) unlock('ten-minutes');
    if (saved.workKj >= KJ_PER_SLICE) unlock('first-slice');
  }, [saved.rideS, saved.workKj, unlock]);

  /** À appeler quand le trainer accepte une consigne. */
  const onCommand = useCallback(
    (t: Target, ok: boolean) => {
      if (ok && real && t.kind === 'sim' && t.gradePct >= 5) unlock('climb');
    },
    [real, unlock],
  );

  const dismissToast = useCallback(() => setToasts((t) => t.slice(1)), []);
  const achievementXp = ACHIEVEMENTS.reduce((sum, a) => sum + (saved.unlocked[a.id] ? a.xp : 0), 0);
  const xp = achievementXp + Math.floor(saved.workKj / KJ_PER_XP);

  return {
    xp,
    unlocked: saved.unlocked,
    workKj: saved.workKj,
    slices: saved.workKj / KJ_PER_SLICE,
    toasts,
    dismissToast,
    unlock,
    onCommand,
    reset: () => setSaved({ unlocked: {}, workKj: 0, rideS: 0 }),
  };
}
