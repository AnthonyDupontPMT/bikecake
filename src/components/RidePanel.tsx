import { useState } from 'react';
import type { Ride } from '../ride/recorder';
import { summarize } from '../ride/recorder';
import type { RecorderState } from '../ride/recorder';

interface Props {
  state: RecorderState;
  current: Ride | null;
  interrupted: Ride | null;
  connected: boolean;
  weightKg: number;
  onWeight: (kg: number) => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onDiscard: () => void;
  onRestore: () => void;
  onFinishInterrupted: () => void;
}

export function fmtDuration(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const p = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(sec)}` : `${m}:${p(sec)}`;
}

/** Démarrer, mettre en pause et terminer une sortie. */
export function RidePanel(p: Props) {
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [weightText, setWeightText] = useState(String(p.weightKg));
  const commitWeight = () => {
    const w = Number(weightText);
    if (w >= 30 && w <= 200) p.onWeight(w);
    else setWeightText(String(p.weightKg));
  };
  const sum = p.current ? summarize(p.current) : null;
  return (
    <section className="card ride">
      <header>
        <h2>Sortie</h2>
        <span className={`rec rec-${p.state}`}>{p.state === 'recording' ? '● Enregistrement' : p.state === 'paused' ? 'En pause' : 'Prête'}</span>
      </header>

      {p.interrupted && p.state === 'idle' && (
        <div className="hint">
          Une sortie a été interrompue ({fmtDuration(summarize(p.interrupted).movingS)}).
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn small" onClick={p.onRestore}>Reprendre</button>
            <button className="btn small ghost" onClick={p.onFinishInterrupted}>La terminer et l’enregistrer</button>
          </div>
        </div>
      )}

      {sum && (
        <div className="ride-stats">
          <div><span className="muted small">Durée</span><strong className="num">{fmtDuration(sum.movingS)}</strong></div>
          <div><span className="muted small">Distance</span><strong className="num">{(sum.distanceM / 1000).toFixed(2)} km</strong></div>
          <div><span className="muted small">Puiss. moy.</span><strong className="num">{sum.avgPowerW !== undefined ? Math.round(sum.avgPowerW) : '—'} W</strong></div>
          <div><span className="muted small">Travail</span><strong className="num">{Math.round(sum.workKj)} kJ</strong></div>
        </div>
      )}

      <div className="row ride-actions">
        {p.state === 'idle' && (
          <button className="btn primary big" onClick={p.onStart} disabled={!p.connected} title={p.connected ? '' : 'Connectez le trainer d’abord'}>
            Démarrer la sortie
          </button>
        )}
        {p.state === 'recording' && <button className="btn big" onClick={p.onPause}>Pause</button>}
        {p.state === 'paused' && <button className="btn primary big" onClick={p.onResume}>Reprendre</button>}
        {p.state !== 'idle' && <button className="btn big stop" onClick={p.onStop}>Terminer</button>}
        {p.state !== 'idle' && (
          <button
            className="link"
            onClick={() => (confirmDiscard ? (p.onDiscard(), setConfirmDiscard(false)) : setConfirmDiscard(true))}
            onBlur={() => setConfirmDiscard(false)}
          >
            {confirmDiscard ? 'Sûr ? Toucher encore pour jeter la sortie' : 'Jeter la sortie'}
          </button>
        )}
      </div>

      {p.state === 'idle' && (
        <label className="weight">
          <span className="muted small">Votre poids (pour la vitesse virtuelle)</span>
          <span className="row">
            <input type="number" inputMode="numeric" min={30} max={200} value={weightText} id="weight"
              onChange={(e) => setWeightText(e.target.value)} onBlur={commitWeight}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
            <span className="muted small">kg (+ 9 kg de vélo)</span>
          </span>
        </label>
      )}
    </section>
  );
}
