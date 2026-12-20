import { useEffect, useRef, useState } from 'react';
import type { CommandResult, Target, Trainer, TrainerCapabilities } from '../ble/types';
import { GEAR_COUNT, NEUTRAL_GEAR, clampGear, effectiveGrade, shiftFromKey } from '../ride/gears';

export type Mode = Target['kind'] | 'route';

interface Props {
  trainer: Trainer | null;
  capabilities?: TrainerCapabilities;
  enabled: boolean;
  onTargetChange: (t: Target) => void;
  onResult?: (t: Target, ok: boolean) => void;
  /** Pente du parcours à la position actuelle (mode Parcours). */
  routeGradePct?: number;
  /** Pente de la route en vigueur (pour la physique) et mode actif. */
  onRoadChange?: (roadGradePct: number, mode: Mode) => void;
  /** Séance en cours : elle pilote le trainer (watts en ERG, ou null pour la roue libre). */
  override?: { label: string; watts: number | null };
  /** Vitesse virtuelle en vigueur (pour le tableau de bord 3D), ou undefined si sans objet. */
  onGearChange?: (gear: number | undefined) => void;
  /** Demande externe de changement de mode (ex. bouton « Passer en Parcours »). */
  modeRequest?: { mode: Mode; n: number };
}

const MODES: { id: Mode; label: string; help: string; full?: string }[] = [
  { id: 'free', label: 'Libre', help: 'Route plate. Changez de vitesse avec − et +.' },
  { id: 'erg', label: 'ERG', help: 'Le trainer tient la puissance, quelle que soit la cadence.' },
  { id: 'route', label: 'Parcours', help: 'Boucle du Fraisier : la pente suit le profil de la route. Les vitesses s’y ajoutent.' },
  { id: 'sim', label: 'Pente', help: 'Le trainer simule une route en montée ou en descente. Les vitesses s’y ajoutent.' },
  { id: 'resistance', label: 'Résist.', full: 'Résistance', help: 'Frein fixe, sur l’échelle du trainer.' },
];

const STEP = { erg: 5, sim: 0.5 };
const BIG_STEP = { erg: 25, sim: 2 };

export function ControlPanel({ trainer, capabilities, enabled, onTargetChange, onResult, routeGradePct = 0, onRoadChange, override, onGearChange, modeRequest }: Props) {
  // Par défaut : Parcours (la route en 3D), puis le dernier mode choisi.
  const [mode, setModeState] = useState<Mode>(() => {
    try {
      const m = localStorage.getItem('bikecake.mode.v1') as Mode | null;
      return m && ['free', 'erg', 'route', 'sim', 'resistance'].includes(m) ? m : 'route';
    } catch {
      return 'route';
    }
  });
  const setMode = (m: Mode) => {
    setModeState(m);
    try {
      localStorage.setItem('bikecake.mode.v1', m);
    } catch {
      /* indisponible */
    }
  };
  const [watts, setWatts] = useState(150);
  const [grade, setGrade] = useState(0);
  const [level, setLevel] = useState<number | null>(null);
  const [gear, setGear] = useState(NEUTRAL_GEAR);
  const [result, setResult] = useState<CommandResult & { at: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const lastSent = useRef<{ trainer: Trainer; key: string } | null>(null);

  const range = capabilities?.powerRange;
  const ergMax = Math.min(range?.max ?? 1000, 1000);
  const ergMin = Math.max(range?.min ?? 0, 0);
  // Échelle de résistance du trainer (D100 : 0–10), sinon 0–100.
  const rr = capabilities?.resistanceRange;
  const resMin = rr ? rr.min : 0;
  const resMax = rr && rr.max > rr.min ? rr.max : 100;
  const resStep = rr && rr.step > 0 ? rr.step : resMax <= 20 ? 0.5 : 5;
  // Boutons : environ 20 crans sur toute l'échelle (D100 : 0,5), même si le trainer accepte plus fin.
  const resNudge = Math.max(resStep, roundTo((resMax - resMin) / 20, resStep));
  const lvl = clamp(level ?? resMin + (resMax - resMin) * 0.3, resMin, resMax);
  const usesGears = (mode === 'free' || mode === 'sim' || mode === 'route') && !!capabilities?.sim;

  const supported = (m: Mode) =>
    m === 'free' || m === 'route' ? true : m === 'erg' ? !!capabilities?.erg : m === 'sim' ? !!capabilities?.sim : !!capabilities?.resistance;

  // En Libre et en Pente, la vitesse virtuelle s'ajoute à la pente de la route.
  // Parcours : pente arrondie à 0,5 % pour ne pas envoyer une commande à chaque mètre.
  const roadGrade = mode === 'sim' ? grade : mode === 'route' ? Math.round(routeGradePct * 2) / 2 : 0;
  useEffect(() => {
    onRoadChange?.(roadGrade, mode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roadGrade, mode]);
  const freeTarget: Target = usesGears && gear !== NEUTRAL_GEAR ? { kind: 'sim', gradePct: effectiveGrade(0, gear) } : { kind: 'free' };
  const target: Target = override
    ? override.watts !== null && capabilities?.erg
      ? { kind: 'erg', watts: override.watts }
      : freeTarget
    : mode === 'erg'
      ? { kind: 'erg', watts }
      : mode === 'resistance'
        ? { kind: 'resistance', level: roundTo(lvl, resStep) }
        : usesGears && (mode === 'sim' || mode === 'route' || gear !== NEUTRAL_GEAR)
          ? { kind: 'sim', gradePct: effectiveGrade(roadGrade, gear) }
          : mode === 'sim' || (mode === 'route' && capabilities?.sim)
            ? { kind: 'sim', gradePct: roadGrade }
            : { kind: 'free' };

  // Envoie la consigne au trainer, avec un léger délai pour ne pas inonder le lien pendant un glissement de curseur.
  const key = JSON.stringify(target);
  useEffect(() => {
    onTargetChange(target);
    if (!enabled || !trainer) return;
    // Après une reconnexion, le trainer réapplique lui-même sa dernière consigne.
    if (lastSent.current?.trainer === trainer && lastSent.current.key === key) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      lastSent.current = { trainer, key };
      const res = await trainer.setTarget(target);
      setResult({ ...res, at: Date.now() });
      onResult?.(target, res.ok);
    }, 250);
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, trainer]);

  const nudge = (dir: 1 | -1, big = false) => {
    if (mode === 'erg') setWatts((w) => clamp(w + dir * (big ? BIG_STEP.erg : STEP.erg), ergMin, ergMax));
    if (mode === 'sim') setGrade((g) => round1(clamp(g + dir * (big ? BIG_STEP.sim : STEP.sim), -10, 20)));
    if (mode === 'resistance') setLevel(roundTo(clamp(lvl + dir * resNudge * (big ? 2 : 1), resMin, resMax), resStep));
  };

  useEffect(() => {
    if (modeRequest && supported(modeRequest.mode)) setMode(modeRequest.mode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modeRequest?.n]);

  const shift = (dir: 1 | -1) => setGear((g) => clampGear(g + dir));
  const gearShown = usesGears && !(override && override.watts !== null) ? gear : undefined;
  useEffect(() => {
    onGearChange?.(gearShown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gearShown]);

  // Raccourcis clavier : ↑/↓ ajustent, Maj pour un grand pas ; 1–4 choisissent le mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      if (override && override.watts !== null) return;
      const dir = shiftFromKey(e.key);
      if (dir && usesGears) {
        e.preventDefault();
        shift(dir);
        return;
      }
      // Sans vitesses (ERG, Résistance) : + / − (clavier ou Zwift Click) règlent la consigne.
      if (dir && (e.key === '+' || e.key === '-') && !override && mode !== 'free' && mode !== 'route') {
        e.preventDefault();
        nudge(dir);
        return;
      }
      if (override) return;
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        nudge(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey);
      }
      const idx = ['1', '2', '3', '4', '5'].indexOf(e.key);
      if (idx >= 0 && supported(MODES[idx].id)) setMode(MODES[idx].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const current = MODES.find((m) => m.id === mode)!;

  return (
    <section className="card control">
      <header>
        <h2>Consigne</h2>
        {result && (
          <span className={`chip ${result.ok ? 'chip-ok' : 'chip-err'}`} key={result.at}>
            {result.ok ? '✓' : '✕'} {result.message}
          </span>
        )}
      </header>
      {override && (
        <div className="override">
          <span className="muted small">Pilotée par la séance « {override.label} »</span>
          <strong className="num">{override.watts !== null ? `${override.watts} W (ERG)` : 'Roue libre'}</strong>
        </div>
      )}
      {!override && <div className="tabs" role="tablist">
        {MODES.map((m, i) => (
          <button
            key={m.id}
            role="tab"
            aria-selected={mode === m.id}
            className={`tab${mode === m.id ? ' active' : ''}`}
            disabled={!supported(m.id)}
            aria-label={m.full ?? m.label}
            title={supported(m.id) ? `${m.full ?? m.label} (touche ${i + 1})` : 'Non pris en charge par ce trainer'}
            onClick={() => setMode(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>}
      {!override && <p className="muted small">{current.help}</p>}

      {!override && mode !== 'free' && mode !== 'route' && (
        <div className="setpoint">
          <button className="btn round" onClick={() => nudge(-1)} aria-label="Diminuer">−</button>
          <div className="setpoint-value">
            {mode === 'erg' && <><span className="num">{watts}</span><span className="unit">W</span></>}
            {mode === 'sim' && <><span className="num">{grade > 0 ? '+' : ''}{grade.toFixed(1)}</span><span className="unit">%</span></>}
            {mode === 'resistance' && <><span className="num">{fmt(lvl, resStep)}</span><span className="unit">/ {fmt(resMax, resStep)}</span></>}
          </div>
          <button className="btn round" onClick={() => nudge(1)} aria-label="Augmenter">+</button>
        </div>
      )}
      {!override && mode === 'erg' && (
        <input type="range" min={ergMin} max={ergMax} step={5} value={watts} onChange={(e) => setWatts(+e.target.value)} aria-label="Puissance cible" />
      )}
      {!override && mode === 'sim' && (
        <input type="range" min={-10} max={20} step={0.5} value={grade} onChange={(e) => setGrade(+e.target.value)} aria-label="Pente" />
      )}
      {!override && mode === 'resistance' && (
        <input type="range" min={resMin} max={resMax} step={resStep} value={lvl} onChange={(e) => setLevel(+e.target.value)} aria-label="Résistance" />
      )}
      {usesGears && !(override && override.watts !== null) && (
        <div className="gears" aria-label="Vitesses virtuelles">
          <button className="btn gear-btn" onClick={() => shift(-1)} disabled={gear <= 1} aria-label="Vitesse plus facile">−</button>
          <div className="gear-value">
            <div className="small muted">Vitesse</div>
            <div><span className="num">{gear}</span><span className="unit">/ {GEAR_COUNT}</span></div>
            <div className="small muted">pente ressentie {signed(effectiveGrade(roadGrade, gear))}{'\u00a0'}%</div>
          </div>
          <button className="btn gear-btn" onClick={() => shift(1)} disabled={gear >= GEAR_COUNT} aria-label="Vitesse plus dure">+</button>
        </div>
      )}
      {!enabled && <p className="muted small">Connectez le trainer pour envoyer une consigne.</p>}
      {!override && (
        <p className="muted small kbd-help">
          Clavier : <kbd>+</kbd> <kbd>−</kbd> vitesses, <kbd>↑</kbd> <kbd>↓</kbd> consigne (<kbd>Maj</kbd> grand pas), <kbd>1</kbd>–<kbd>5</kbd> mode.
        </p>
      )}
    </section>
  );
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round1 = (v: number) => Math.round(v * 10) / 10;
const roundTo = (v: number, step: number) => Math.round(Math.round(v / step) * step * 10) / 10;
const fmt = (v: number, step: number) => (step < 1 ? v.toFixed(1) : String(Math.round(v)));
const signed = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`;
