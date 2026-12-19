import { useEffect, useRef, useState } from 'react';
import type { CommandResult, Target, Trainer, TrainerCapabilities } from '../ble/types';

type Mode = Target['kind'];

interface Props {
  trainer: Trainer | null;
  capabilities?: TrainerCapabilities;
  enabled: boolean;
  onTargetChange: (t: Target) => void;
  onResult?: (t: Target, ok: boolean) => void;
}

const MODES: { id: Mode; label: string; help: string }[] = [
  { id: 'free', label: 'Libre', help: 'Route plate, résistance douce.' },
  { id: 'erg', label: 'ERG', help: 'Le trainer tient la puissance, quelle que soit la cadence.' },
  { id: 'sim', label: 'Pente', help: 'Le trainer simule une route en montée ou en descente.' },
  { id: 'resistance', label: 'Résistance', help: 'Frein fixe, en pourcentage.' },
];

const STEP = { erg: 5, sim: 0.5, resistance: 5 };
const BIG_STEP = { erg: 25, sim: 2, resistance: 10 };

export function ControlPanel({ trainer, capabilities, enabled, onTargetChange, onResult }: Props) {
  const [mode, setMode] = useState<Mode>('free');
  const [watts, setWatts] = useState(150);
  const [grade, setGrade] = useState(0);
  const [level, setLevel] = useState(20);
  const [result, setResult] = useState<CommandResult & { at: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const lastSent = useRef<{ trainer: Trainer; key: string } | null>(null);

  const range = capabilities?.powerRange;
  const ergMax = Math.min(range?.max ?? 1000, 1000);
  const ergMin = Math.max(range?.min ?? 0, 0);

  const supported = (m: Mode) =>
    m === 'free' ? true : m === 'erg' ? !!capabilities?.erg : m === 'sim' ? !!capabilities?.sim : !!capabilities?.resistance;

  const target: Target =
    mode === 'erg' ? { kind: 'erg', watts } : mode === 'sim' ? { kind: 'sim', gradePct: grade } : mode === 'resistance' ? { kind: 'resistance', level } : { kind: 'free' };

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
    if (mode === 'resistance') setLevel((l) => clamp(l + dir * (big ? BIG_STEP.resistance : STEP.resistance), 0, 100));
  };

  // Raccourcis clavier : ↑/↓ ajustent, Maj pour un grand pas ; 1–4 choisissent le mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        nudge(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey);
      }
      const idx = ['1', '2', '3', '4'].indexOf(e.key);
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
      <div className="tabs" role="tablist">
        {MODES.map((m, i) => (
          <button
            key={m.id}
            role="tab"
            aria-selected={mode === m.id}
            className={`tab${mode === m.id ? ' active' : ''}`}
            disabled={!supported(m.id)}
            title={supported(m.id) ? `Touche ${i + 1}` : 'Non pris en charge par ce trainer'}
            onClick={() => setMode(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>
      <p className="muted small">{current.help}</p>

      {mode !== 'free' && (
        <div className="setpoint">
          <button className="btn round" onClick={() => nudge(-1)} aria-label="Diminuer">−</button>
          <div className="setpoint-value">
            {mode === 'erg' && <><span className="num">{watts}</span><span className="unit">W</span></>}
            {mode === 'sim' && <><span className="num">{grade > 0 ? '+' : ''}{grade.toFixed(1)}</span><span className="unit">%</span></>}
            {mode === 'resistance' && <><span className="num">{level}</span><span className="unit">%</span></>}
          </div>
          <button className="btn round" onClick={() => nudge(1)} aria-label="Augmenter">+</button>
        </div>
      )}
      {mode === 'erg' && (
        <input type="range" min={ergMin} max={ergMax} step={5} value={watts} onChange={(e) => setWatts(+e.target.value)} aria-label="Puissance cible" />
      )}
      {mode === 'sim' && (
        <input type="range" min={-10} max={20} step={0.5} value={grade} onChange={(e) => setGrade(+e.target.value)} aria-label="Pente" />
      )}
      {mode === 'resistance' && (
        <input type="range" min={0} max={100} step={1} value={level} onChange={(e) => setLevel(+e.target.value)} aria-label="Résistance" />
      )}
      {!enabled && <p className="muted small">Connectez le trainer pour envoyer une consigne.</p>}
      <p className="muted small kbd-help">
        Clavier : <kbd>↑</kbd> <kbd>↓</kbd> ajuster (<kbd>Maj</kbd> grand pas), <kbd>1</kbd>–<kbd>4</kbd> mode.
      </p>
    </section>
  );
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round1 = (v: number) => Math.round(v * 10) / 10;
