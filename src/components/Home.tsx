import { ACHIEVEMENTS, levelFor } from '../game/achievements';

export type Entry = 'solo' | 'world' | 'private';
export type Activity = 'ride' | 'workout' | 'race';

const ART = {
  road: <svg viewBox="0 0 120 70" aria-hidden="true"><path d="M0 60 L30 30 L50 45 L75 15 L120 55 L120 70 L0 70Z" fill="#ffffff55" /><path d="M0 64 C30 50 60 70 120 52" stroke="#fff" strokeWidth="4" fill="none" strokeDasharray="8 7" /><circle cx="95" cy="16" r="8" fill="#fff8" /></svg>,
  world: <svg viewBox="0 0 120 70" aria-hidden="true"><circle cx="60" cy="38" r="28" fill="#ffffff40" /><path d="M32 38h56M60 10c12 10 12 46 0 56M60 10c-12 10-12 46 0 56" stroke="#fff" strokeWidth="3" fill="none" /><circle cx="22" cy="20" r="5" fill="#fff" /><circle cx="100" cy="54" r="5" fill="#fff" /><circle cx="98" cy="16" r="4" fill="#fffa" /></svg>,
  room: <svg viewBox="0 0 120 70" aria-hidden="true"><circle cx="35" cy="30" r="14" fill="#ffffff70" /><circle cx="62" cy="24" r="16" fill="#fff" /><circle cx="88" cy="32" r="12" fill="#ffffff70" /><path d="M10 70c4-16 46-16 50 0M40 70c4-20 46-20 50 0M70 70c4-14 40-14 44 0" fill="#ffffff55" /></svg>,
  bars: <svg viewBox="0 0 120 70" aria-hidden="true">{[10, 26, 42, 58, 74, 90, 106].map((x, i) => <rect key={x} x={x - 6} y={70 - [20, 45, 25, 55, 25, 60, 20][i]} width="12" height={[20, 45, 25, 55, 25, 60, 20][i]} rx="3" fill="#ffffff70" />)}</svg>,
  podium: <svg viewBox="0 0 120 70" aria-hidden="true"><rect x="45" y="22" width="30" height="48" rx="3" fill="#ffffff80" /><rect x="12" y="38" width="30" height="32" rx="3" fill="#ffffff55" /><rect x="78" y="46" width="30" height="24" rx="3" fill="#ffffff55" /><path d="M60 4l4 8 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z" fill="#fff" /></svg>,
};

const ENTRIES: { id: Entry; title: string; pitch: string; art: JSX.Element }[] = [
  { id: 'solo', title: 'Solo', pitch: 'Balade sur une route, séance guidée ou course contre des cyclistes virtuels.', art: ART.road },
  { id: 'world', title: 'Monde libre', pitch: 'Tout le monde roule ensemble, sur la même route. Rejoins-les.', art: ART.world },
  { id: 'private', title: 'Salon privé', pitch: 'Un code à partager, un salon, et tout le monde part ensemble.', art: ART.room },
];

export const ENTRY_TITLE: Record<Entry, string> = { solo: 'Solo', world: 'Monde libre', private: 'Salon privé' };
export const ACTIVITY_TITLE: Record<Activity, string> = { ride: 'Balade', workout: 'Entraînement', race: 'Course' };

/** Ce qu'on peut faire, seul ou avec d'autres : les mêmes choix partout. */
export function activities(entry: Entry): { id: Activity; title: string; pitch: string; art: JSX.Element }[] {
  const solo = entry === 'solo';
  return [
    { id: 'ride', title: 'Balade', pitch: solo ? 'Une route en 3D, à ton rythme. La pente se sent dans les jambes.' : 'Rouler ensemble, chacun à son rythme, sur la même route.', art: ART.road },
    { id: 'workout', title: 'Entraînement', pitch: solo ? 'Des séances guidées : le trainer tient les watts pour toi.' : 'Ta séance guidée, au milieu des autres cyclistes.', art: ART.bars },
    { id: 'race', title: 'Course', pitch: solo ? 'Contre des cyclistes virtuels de ton niveau, jusqu’au podium.' : 'Une course avec les cyclistes présents : départ commun, classement en direct.', art: ART.podium },
  ];
}

/** Grandes tuiles de mode (accueil et page Solo). */
export function ModeTiles<T extends string>({ items, onPick, kind }: { items: { id: T; title: string; pitch: string; art: JSX.Element }[]; onPick: (id: T) => void; kind: string }) {
  return (
    <div className="mode-grid">
      {items.map((m) => (
        <button key={m.id} className={`mode-tile ${kind}-${m.id}`} onClick={() => onPick(m.id)} aria-label={m.title}>
          <span className="mode-art">{m.art}</span>
          <span className="mode-title">{m.title}</span>
          <span className="mode-pitch">{m.pitch}</span>
        </button>
      ))}
    </div>
  );
}

interface Props {
  name: string;
  color: string;
  xp: number;
  slices: number;
  unlocked: Record<string, number>;
  rideActive: boolean;
  connected: boolean;
  onEntry: (e: Entry) => void;
  onRide: () => void;
  onGarage: () => void;
  onVitrine: () => void;
  /** Départ rapide : balade solo sur la route choisie. */
  quick: { route: string; world: string; onGo: () => void; onChange: () => void };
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

      {!p.rideActive && (
        <section className="quick-ride">
          <button className="quick-go" onClick={p.quick.onGo} aria-label={`Rouler : balade sur ${p.quick.route}`}>
            <span className="qg-label">Rouler</span>
            <span className="qg-sub">Balade sur {p.quick.route}{p.quick.world ? ` · ${p.quick.world}` : ''}</span>
          </button>
          <button className="btn ghost quick-change" onClick={p.quick.onChange}>Changer de route</button>
        </section>
      )}

      <h2 className="home-title">Comment veux-tu rouler ?</h2>
      <ModeTiles items={ENTRIES} onPick={p.onEntry} kind="entry" />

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
