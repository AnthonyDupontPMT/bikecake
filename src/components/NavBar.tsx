export type Screen = 'ride' | 'routes' | 'workouts' | 'race' | 'me';

const ICONS: Record<Screen, JSX.Element> = {
  ride: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="16" r="3.5" /><circle cx="18" cy="16" r="3.5" /><path d="M6 16l4-7h5l3 7M10 9l3 7M13 6h3" /></svg>
  ),
  routes: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18l5-9 4 6 3-4 6 7z" /><circle cx="17" cy="6" r="2" /></svg>
  ),
  workouts: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20V13M8 20V8M13 20V11M18 20V5M21 20H2" /></svg>
  ),
  race: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v4a5 5 0 01-10 0zM7 6H4a3 3 0 003 4M17 6h3a3 3 0 01-3 4M12 13v4M8 20h8" /></svg>
  ),
  me: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 20a8 8 0 0116 0" /></svg>
  ),
};

const ITEMS: { id: Screen; label: string }[] = [
  { id: 'ride', label: 'Rouler' },
  { id: 'routes', label: 'Routes' },
  { id: 'workouts', label: 'Séances' },
  { id: 'race', label: 'Courses' },
  { id: 'me', label: 'Moi' },
];

/** Navigation principale : barre du bas sur téléphone/tablette en portrait, rail à gauche sinon. */
export function NavBar({ screen, onChange, badges }: { screen: Screen; onChange: (s: Screen) => void; badges: Partial<Record<Screen, boolean>> }) {
  return (
    <nav className="navbar" aria-label="Navigation principale">
      {ITEMS.map((it) => (
        <button
          key={it.id}
          className={`nav-item${screen === it.id ? ' active' : ''}`}
          aria-current={screen === it.id ? 'page' : undefined}
          aria-label={it.label}
          onClick={() => onChange(it.id)}
        >
          {ICONS[it.id]}
          <span>{it.label}</span>
          {badges[it.id] && <i className="nav-badge" aria-hidden="true" />}
        </button>
      ))}
    </nav>
  );
}
