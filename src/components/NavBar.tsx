export type Screen = 'home' | 'mode' | 'route' | 'details' | 'ride' | 'garage' | 'me';
/** Écrans du menu. On n'arrive sur Rouler qu'en lançant une sortie depuis l'accueil ; « En selle » y ramène pendant une sortie. */
type NavId = 'home' | 'ride' | 'garage' | 'me';

const ICONS: Record<NavId, JSX.Element> = {
  home: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10" /></svg>
  ),
  garage: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L4.8 8.2l5-.7z" /></svg>
  ),
  ride: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="16" r="3.5" /><circle cx="18" cy="16" r="3.5" /><path d="M6 16l4-7h5l3 7M10 9l3 7M13 6h3" /></svg>
  ),
  me: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 20a8 8 0 0116 0" /></svg>
  ),
};

const ITEMS: { id: NavId; label: string }[] = [
  { id: 'ride', label: 'En selle' },
  { id: 'home', label: 'Accueil' },
  { id: 'garage', label: 'Garage' },
  { id: 'me', label: 'Profil' },
];

/** Les étapes de préparation d'une sortie s'affichent « sous » l'accueil. */
const navOf = (s: Screen): NavId => (s === 'mode' || s === 'route' || s === 'details' ? 'home' : s);

/** Navigation principale : barre du bas sur téléphone/tablette en portrait, rail à gauche sinon. */
export function NavBar({ screen, onChange, riding }: { screen: Screen; onChange: (s: Screen) => void; riding: boolean }) {
  const cur = navOf(screen);
  return (
    <nav className="navbar" aria-label="Navigation principale">
      {ITEMS.filter((it) => it.id !== 'ride' || riding).map((it) => (
        <button
          key={it.id}
          className={`nav-item${cur === it.id ? ' active' : ''}${it.id === 'ride' ? ' riding' : ''}`}
          aria-current={cur === it.id ? 'page' : undefined}
          aria-label={it.label}
          onClick={() => onChange(it.id)}
        >
          {ICONS[it.id]}
          <span>{it.label}</span>
          {it.id === 'ride' && <i className="nav-badge" aria-hidden="true" />}
        </button>
      ))}
    </nav>
  );
}
