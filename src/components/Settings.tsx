import { useEffect, useRef, useState } from 'react';
import { describeWorld3D, getWorld3DState, onWorld3DState, probeWebGL } from '../world/status';
import { COLORS } from '../../worker/roomCore';
import { clearAll, exportBackup, importBackup, type Quality } from '../settings';
import type { Profile } from '../online/client';

interface Props {
  /** Connecté à un compte : le nom est celui du compte (Profil → Compte pour le changer). */
  nameLocked?: boolean;
  profile: Profile;
  onProfile: (p: Partial<Profile>) => void;
  weightKg: number;
  onWeight: (kg: number) => void;
  ftp: number;
  onFtp: (w: number) => void;
  quality: Quality;
  onQuality: (q: Quality) => void;
  onOnboarding: () => void;
  onClose: () => void;
}

/** Réglages : profil, affichage, données (sauvegarde), aide. */
export function Settings(p: Props) {
  const [name, setName] = useState(p.profile.name);
  const [weight, setWeight] = useState(String(p.weightKg));
  const [ftp, setFtp] = useState(String(p.ftp));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [armed, setArmed] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [gl] = useState(probeWebGL);
  const [w3d, setW3d] = useState(getWorld3DState);
  useEffect(() => onWorld3DState(setW3d), []);

  const save = () => {
    p.onProfile({ name: name.trim() || 'Cycliste' });
    const w = Number(weight);
    if (w >= 30 && w <= 200) p.onWeight(w);
    const f = Number(ftp);
    if (f >= 50 && f <= 600) p.onFtp(f);
    setMsg({ ok: true, text: 'Enregistré.' });
  };

  const backup = () => {
    const text = JSON.stringify(exportBackup(), null, 1);
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bikecake-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    setMsg({ ok: true, text: 'Sauvegarde téléchargée : gardez ce fichier pour tout retrouver sur un autre appareil.' });
  };

  const restore = async (f?: File) => {
    if (!f) return;
    try {
      const n = importBackup(await f.text());
      setMsg({ ok: true, text: `Sauvegarde restaurée (${n} éléments). Rechargement…` });
      setTimeout(() => location.reload(), 800);
    } catch (err) {
      setMsg({ ok: false, text: `Restauration impossible : ${err instanceof Error ? err.message : String(err)}` });
    }
  };

  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="Réglages" onClick={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className="modal">
        <header>
          <h2>Réglages</h2>
          <button className="btn small ghost" onClick={p.onClose}>Fermer</button>
        </header>

        <h3>Profil</h3>
        <div className="form-grid">
          <label htmlFor="set-name">Nom</label>
          <input id="set-name" className="text" value={name} maxLength={20} readOnly={!!p.nameLocked} title={p.nameLocked ? 'Nom du compte : Profil → Compte pour le changer' : undefined} onChange={(e) => setName(e.target.value)} />
          <label htmlFor="set-weight">Poids (kg)</label>
          <input id="set-weight" className="text" type="number" inputMode="numeric" min={30} max={200} value={weight} onChange={(e) => setWeight(e.target.value)} />
          <label htmlFor="set-ftp">FTP (W)</label>
          <input id="set-ftp" className="text" type="number" inputMode="numeric" min={50} max={600} value={ftp} onChange={(e) => setFtp(e.target.value)} />
          <span>Maillot</span>
          <span className="colors" role="radiogroup" aria-label="Couleur du maillot (réglages)">
            {COLORS.map((c) => (
              <button key={c} role="radio" aria-checked={p.profile.color === c} aria-label={`Couleur ${c}`} className={`swatch${p.profile.color === c ? ' on' : ''}`} style={{ background: c }} onClick={() => p.onProfile({ color: c })} />
            ))}
          </span>
        </div>
        <button className="btn small primary" onClick={save}>Enregistrer le profil</button>

        <h3>Affichage 3D</h3>
        <div className="row" role="radiogroup" aria-label="Qualité 3D">
          {([['auto', 'Automatique'], ['photo', 'Photo'], ['high', 'Belle'], ['low', 'Légère (appareils modestes)']] as const).map(([q, label]) => (
            <button key={q} role="radio" aria-checked={p.quality === q} className={`btn small${p.quality === q ? ' primary' : ' ghost'}`} onClick={() => p.onQuality(q)}>{label}</button>
          ))}
        </div>
        <p className="muted small">« Photo » : textures photographiées et lumière du ciel (1,2 Mo de plus à la première fois). « Automatique » (par défaut) commence en Photo sur tous les appareils, et descend d’un cran si la 3D passe sous 24 images par seconde (Photo aussi, vers Belle).</p>

        <h3>Données</h3>
        <p className="muted small">Tout (sorties, séances, routes, records, progression) reste dans ce navigateur. Une sauvegarde permet de le retrouver ailleurs.</p>
        <div className="row">
          <button className="btn small" onClick={backup}>Télécharger une sauvegarde</button>
          <button className="btn small ghost" onClick={() => fileRef.current?.click()}>Restaurer une sauvegarde</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden aria-label="Fichier de sauvegarde" onChange={(e) => restore(e.target.files?.[0])} />
          <button className="link" onClick={() => (armed ? (clearAll(), location.reload()) : setArmed(true))} onBlur={() => setArmed(false)}>
            {armed ? 'Toucher encore : tout effacer' : 'Tout effacer'}
          </button>
        </div>

        <h3>Aide</h3>
        <ul className="help">
          <li>iPad / iPhone : ouvrir BikeCake dans l’app <b>Bluefy</b> (Safari n’a pas le Bluetooth). Ordinateur ou Android : Chrome ou Edge.</li>
          <li>Le trainer n’apparaît pas ? Pédalez pour le réveiller, fermez Zwift ou l’app du fabricant, puis « Tous les appareils ».</li>
          <li>Zwift Click : écran Rouler → Appareils → « Connecter le Click ». Ses boutons + et − passent les vitesses.</li>
          <li>Clavier : <kbd>+</kbd> <kbd>−</kbd> vitesses, <kbd>↑</kbd> <kbd>↓</kbd> consigne (<kbd>Maj</kbd> grand pas), <kbd>1</kbd>–<kbd>5</kbd> mode, <kbd>V</kbd> vue 3D.</li>
          <li>Strava : voir le README du projet (une fois, par le propriétaire du serveur).</li>
          <li>Un souci ? Écran Moi → « Avancé : diagnostic » → « Copier le rapport ».</li>
        </ul>
        <button className="btn small ghost" onClick={p.onOnboarding}>Revoir l’accueil</button>

        <h3>À propos</h3>
        <dl className="caps about">
          <dt>Version</dt><dd className="num" id="app-version">{__APP_VERSION__}</dd>
          <dt>3D</dt><dd id="gl-status">{describeWorld3D(w3d, gl)}</dd>
          <dt>Bluetooth</dt><dd>{'bluetooth' in navigator ? 'disponible' : 'absent de ce navigateur'}</dd>
          <dt>Navigateur</dt><dd className="small">{navigator.userAgent}</dd>
        </dl>
        <p className="muted small">Si quelque chose ne marche pas, donnez ces lignes (ou « Copier le rapport » du Diagnostic).</p>
        {msg && <div className={msg.ok ? 'hint' : 'error'} style={{ marginTop: 10 }}>{msg.text}</div>}
      </div>
    </div>
  );
}
