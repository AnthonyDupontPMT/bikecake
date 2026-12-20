import { useEffect, useState } from 'react';
import type { Route } from '../ride/route';
import type { WorldState } from '../world/world3d';
import { BUILT_IN } from '../workout/model';
import { World3D } from './World3D';
import { WorkoutProfile } from './WorkoutProfile';
import { Logo } from './Logo';

type Hud = Parameters<typeof World3D>[0]['hud'];

interface Props {
  route: Route;
  state: WorldState;
  hud: Hud;
  quality: 'auto' | 'photo' | 'high' | 'low';
  onExit: () => void;
  onTryForReal: () => void;
}

const SLIDES: { title: string; text: string; visual?: 'workout' | 'race' | 'friends' | 'click' | 'routes' | 'strava' }[] = [
  { title: 'Ton home trainer, en Bluetooth', text: 'Branche, pédale : puissance, cadence, vitesse et cardio en direct. Le D100 durcit dans les montées.' },
  { title: 'Des routes en 3D', text: 'Trois routes maison, ou ta propre montée importée en GPX. La pente que tu vois est celle que tu sens.', visual: 'routes' },
  { title: 'Des séances qui te guident', text: 'Le trainer tient les watts pour toi (ERG). Test FTP, import .zwo, éditeur.', visual: 'workout' },
  { title: 'Des courses contre les pâtissiers', text: '7 cyclistes virtuels à ta mesure, classement en direct, catégories par W/kg.', visual: 'race' },
  { title: 'Rouler entre amis', text: 'Un code, un lien : on se voit sur la route, on profite de l’aspiration.', visual: 'friends' },
  { title: 'Zwift Click et Strava', text: 'Les boutons + / − du Click passent les vitesses ; chaque sortie part sur Strava.', visual: 'click' },
];

const SLIDE_MS = 6500;

/** Mode vitrine : la 3D en plein écran, des chiffres qui bougent, les points forts qui défilent. */
export function Vitrine(p: Props) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const t = setTimeout(() => setI((x) => (x + 1) % SLIDES.length), SLIDE_MS);
    return () => clearTimeout(t);
  }, [i, paused]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && p.onExit();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [p]);
  const s = SLIDES[i];
  return (
    <div className="vitrine" role="dialog" aria-modal="true" aria-label="Vitrine BikeCake">
      <World3D route={p.route} state={p.state} hud={p.hud} quality={p.quality} initialView="cinema" />
      <div className="vt-brand"><Logo size={34} /><span>BikeCake</span><small>Pédale, gagne ta part.</small></div>
      <div className="vt-actions">
        <button className="btn primary" onClick={p.onTryForReal}>Essayer pour de vrai</button>
        <button className="btn ghost vt-exit" onClick={p.onExit}>Quitter</button>
      </div>
      <section className="vt-card" key={i} onClick={() => setPaused((x) => !x)} aria-live="polite">
        <div className="vt-text">
          <strong>{s.title}</strong>
          <p>{s.text}</p>
        </div>
        {s.visual === 'workout' && <div className="vt-visual"><WorkoutProfile workout={BUILT_IN.find((w) => w.id === 'mille-feuille')!} ftp={220} height={56} /></div>}
        {s.visual === 'race' && (
          <ol className="vt-visual vt-podium">
            <li><i style={{ background: '#ff5d8f' }} />Toi <b>1er</b></li>
            <li><i style={{ background: '#ffb347' }} />Praline <b>+4 s</b></li>
            <li><i style={{ background: '#c792ea' }} />Macaron <b>+9 s</b></li>
          </ol>
        )}
        {s.visual === 'friends' && <div className="vt-visual vt-dots">{['#ff5d8f', '#4fd1a5', '#6cb8ff', '#ffb347'].map((c) => <i key={c} style={{ background: c }} />)}<span>Code <b>FR4IS</b></span></div>}
        {s.visual === 'routes' && <div className="vt-visual vt-tags"><span>Boucle du Fraisier</span><span>Montée du Macaron</span><span>Le Plat Praliné</span><span>+ ton GPX</span></div>}
        {s.visual === 'click' && <div className="vt-visual vt-tags"><span className="big">−</span><span className="big">+</span><span>Strava ✓</span></div>}
        <div className="vt-dots-nav" aria-hidden="true">{SLIDES.map((_, k) => <span key={k} className={k === i ? 'on' : ''} />)}</div>
        {paused && <span className="vt-paused">En pause (toucher pour reprendre)</span>}
      </section>
    </div>
  );
}
