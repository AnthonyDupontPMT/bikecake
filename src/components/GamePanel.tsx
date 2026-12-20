import { useEffect, useState } from 'react';
import { ACHIEVEMENTS, levelFor } from '../game/achievements';
import type { Achievement } from '../game/achievements';
import { Slice } from './Logo';

interface Props {
  xp: number;
  slices: number;
  unlocked: Record<string, number>;
  onReset: () => void;
}

/** Niveau, XP, parts de gâteau brûlées et quêtes d'atelier. */
export function GamePanel({ xp, slices, unlocked, onReset }: Props) {
  const lvl = levelFor(xp);
  const done = ACHIEVEMENTS.filter((a) => unlocked[a.id]).length;
  const whole = Math.floor(slices);
  const [armed, setArmed] = useState(false);
  const next = ACHIEVEMENTS.filter((a) => !unlocked[a.id]).slice(0, 3);
  const quest = (a: Achievement) => (
    <li key={a.id} className={unlocked[a.id] ? 'done' : ''}>
      <span className="check" aria-hidden="true">{unlocked[a.id] ? '✓' : ''}</span>
      <span>
        <strong>{a.title}</strong> <span className="muted">— {a.desc}</span>
      </span>
      <span className="xp">+{a.xp}</span>
    </li>
  );
  return (
    <section className="card game">
      <header>
        <h2>Atelier</h2>
        <span className="muted small">{done}/{ACHIEVEMENTS.length} quêtes</span>
      </header>
      <div className="level">
        <div className="level-badge">{lvl.index}</div>
        <div className="level-text">
          <strong>{lvl.name}</strong>
          <div className="xpbar" role="progressbar" aria-valuenow={Math.round(lvl.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${lvl.progress * 100}%` }} />
          </div>
          <div className="muted small">{xp} XP{lvl.toNext ? ` · encore ${lvl.toNext} XP` : ' · niveau max'}</div>
        </div>
      </div>
      <div className="slices" title="1 part = 350 kJ produits sur un vrai trainer">
        {Array.from({ length: Math.max(3, whole + 1) }, (_, i) => (
          <Slice key={i} fill={Math.min(1, Math.max(0, slices - i))} />
        ))}
        <span className="muted small">{slices.toFixed(2)} part{slices >= 2 ? 's' : ''} brûlée{slices >= 2 ? 's' : ''}</span>
      </div>
      {next.length > 0 && (
        <>
          <h3 className="section-label">Prochaines quêtes</h3>
          <ul className="quests next">{next.map(quest)}</ul>
        </>
      )}
      <details className="all-quests">
        <summary>Toutes les quêtes ({done}/{ACHIEVEMENTS.length})</summary>
        <ul className="quests">{ACHIEVEMENTS.map(quest)}</ul>
      </details>
      <button
        className="link"
        onClick={() => (armed ? (onReset(), setArmed(false)) : setArmed(true))}
        onBlur={() => setArmed(false)}
      >
        {armed ? 'Sûr ? Cliquer encore pour tout effacer' : 'Remettre à zéro'}
      </button>
    </section>
  );
}

/** Bandeau de succès débloqué, qui disparaît seul. */
export function Toast({ item, onDone }: { item?: Achievement; onDone: () => void }) {
  useEffect(() => {
    if (!item) return;
    const id = setTimeout(onDone, 3500);
    return () => clearTimeout(id);
  }, [item, onDone]);
  if (!item) return null;
  return (
    <div className="toast" role="status" key={item.id}>
      <Slice fill={1} size={34} />
      <div>
        <div className="small muted">Quête réussie · +{item.xp} XP</div>
        <strong>{item.title}</strong>
      </div>
    </div>
  );
}
