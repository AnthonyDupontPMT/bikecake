import { ACHIEVEMENTS, levelFor } from '../game/achievements';
import type { Screen } from './NavBar';

export type Mode = Extract<Screen, 'routes' | 'workouts' | 'race' | 'online'>;

const MODES: { id: Mode; title: string; pitch: string; art: JSX.Element }[] = [
  {
    id: 'routes', title: 'Balade', pitch: 'Une route en 3D, à ton rythme. La pente se sent dans les jambes.',
    art: <svg viewBox="0 0 120 70" aria-hidden="true"><path d="M0 60 L30 30 L50 45 L75 15 L120 55 L120 70 L0 70Z" fill="#ffffff55" /><path d="M0 64 C30 50 60 70 120 52" stroke="#fff" strokeWidth="4" fill="none" strokeDasharray="8 7" /><circle cx="95" cy="16" r="8" fill="#fff8" /></svg>,
  },
  {
    id: 'workouts', title: 'Entraînement', pitch: 'Des séances guidées : le trainer tient les watts pour toi.',
    art: <svg viewBox="0 0 120 70" aria-hidden="true">{[10, 26, 42, 58, 74, 90, 106].map((x, i) => <rect key={x} x={x - 6} y={70 - [20, 45, 25, 55, 25, 60, 20][i]} width="12" height={[20, 45, 25, 55, 25, 60, 20][i]} rx="3" fill="#ffffff70" />)}</svg>,
  },
  {
    id: 'race', title: 'Course', pitch: 'Contre les pâtissiers, à ta mesure. Un podium à décrocher.',
    art: <svg viewBox="0 0 120 70" aria-hidden="true"><rect x="45" y="22" width="30" height="48" rx="3" fill="#ffffff80" /><rect x="12" y="38" width="30" height="32" rx="3" fill="#ffffff55" /><rect x="78" y="46" width="30" height="24" rx="3" fill="#ffffff55" /><path d="M60 4l4 8 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z" fill="#fff" /></svg>,
  },
  {
    id: 'online', title: 'En ligne', pitch: 'Roule avec tes amis : un code, un salon, et tout le monde part ensemble.',
    art: <svg viewBox="0 0 120 70" aria-hidden="true"><circle cx="35" cy="30" r="14" fill="#ffffff70" /><circle cx="62" cy="24" r="16" fill="#fff" /><circle cx="88" cy="32" r="12" fill="#ffffff70" /><path d="M10 70c4-16 46-16 50 0M40 70c4-20 46-20 50 0M70 70c4-14 40-14 44 0" fill="#ffffff55" /></svg>,
  },
];

interface Props {
  name: string;
  color: string;
  xp: number;
  slices: number;
  unlocked: Record<string, number>;
  rideActive: boolean;
  connected: boolean;
  onMode: (m: Mode) => void;
  onRide: () => void;
  onGarage: () => void;
  onVitrine: () => void;
}

/** Accueil : le joueur, les modes de jeu, et ce qui l'attend. */
export function Home(p: Props) {
  const lvl = levelFor(p.xp);
  const next = ACHIEVEMENTS.filter((a) => !p.unlocked[a.id]).slice(0, 2);
  return (
    <div className="home">
      <section className="player-card">
        <button className="player-avatar" style={{ background: p.color }} onClick={p.onGarage} aria-label="Personnaliser mon cycliste">
          {p.name.slice(0, 1).toUpperCase()}
        </button>
        <div className="player-text">
          <div className="player-hello">Salut {p.name} !</div>
          <div className="player-level">Niveau {lvl.index} · {lvl.name}</div>
          <div className="xpbar" role="progressbar" aria-label="Expérience" aria-valuenow={Math.round(lvl.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${lvl.progress * 100}%` }} />
          </div>
          <div className="player-sub">{p.xp} XP{lvl.toNext ? ` · encore ${lvl.toNext} XP` : ''} · {p.slices.toFixed(1)} part{p.slices >= 2 ? 's' : ''} de gâteau</div>
        </div>
        {p.rideActive && <button className="btn primary big" onClick={p.onRide}>Reprendre ma sortie</button>}
      </section>

      <h2 className="home-title">Que veux-tu faire ?</h2>
      <div className="mode-grid">
        {MODES.map((m) => (
          <button key={m.id} className={`mode-tile mode-${m.id}`} onClick={() => p.onMode(m.id)} aria-label={m.title}>
            <span className="mode-art">{m.art}</span>
            <span className="mode-title">{m.title}</span>
            <span className="mode-pitch">{m.pitch}</span>
          </button>
        ))}
      </div>

      <div className="home-foot">
        {next.length > 0 && (
          <section className="card quest-teaser">
            <h2 className="section-label">Prochaines quêtes</h2>
            <ul>{next.map((a) => <li key={a.id}><strong>{a.title}</strong> <span className="muted">— {a.desc}</span> <span className="xp">+{a.xp}</span></li>)}</ul>
          </section>
        )}
        <section className="card vitrine-teaser">
          <h2 className="section-label">Montrer BikeCake</h2>
          <p className="muted small">La 3D en plein écran, sans trainer, pour la faire découvrir.</p>
          <button className="btn ghost" onClick={p.onVitrine}>Mode vitrine</button>
        </section>
      </div>
      {!p.connected && <p className="muted small home-hint">Commence par connecter ton home trainer (panneau Équipement), ou essaie le mode démo.</p>}
    </div>
  );
}
