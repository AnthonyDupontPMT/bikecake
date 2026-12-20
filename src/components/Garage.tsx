import { useEffect, useRef, useState } from 'react';
import { importWithRetry } from '../lazyModule';
import { COLORS } from '../../worker/roomCore';
import type { Profile } from '../online/client';
import { FRAME_COLORS, HELMET_COLORS, SKIN_TONES, type Look } from '../look';
import type { Garage as Garage3D } from '../world/garage3d';
import { probeWebGL } from '../world/status';

interface Props {
  profile: Profile;
  onProfile: (p: Partial<Profile>) => void;
  look: Look;
  onLook: (l: Look) => void;
  /** Vrai cycliste humain (qualité Photo) ou cycliste dessiné. */
  realistic: boolean;
  /** Le Garage est à l'écran : sinon l'aperçu 3D s'arrête. */
  active: boolean;
}

function Swatches({ label, colors, value, onPick }: { label: string; colors: string[]; value: string; onPick: (c: string) => void }) {
  return (
    <div className="garage-row">
      <span className="garage-label">{label}</span>
      <span className="colors" role="radiogroup" aria-label={label}>
        {colors.map((c) => (
          <button key={c} role="radio" aria-checked={value === c} aria-label={`${label} ${c}`} className={`swatch${value === c ? ' on' : ''}`} style={{ background: c }} onClick={() => onPick(c)} />
        ))}
      </span>
    </div>
  );
}

/** Garage : son cycliste en 3D sur un plateau, et son apparence. */
export function Garage({ profile, onProfile, look, onLook, realistic, active }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const g = useRef<Garage3D | null>(null);
  const [name, setName] = useState(profile.name);
  const [msg, setMsg] = useState<string | null>('Préparation du vélo…');
  const lookRef = useRef(look);
  lookRef.current = look;
  const jerseyRef = useRef(profile.color);
  jerseyRef.current = profile.color;

  useEffect(() => {
    if (!active || !canvas.current) return;
    if (!probeWebGL().webgl2) {
      setMsg('Aperçu 3D indisponible sur ce navigateur.');
      return;
    }
    let cancelled = false;
    setMsg('Préparation du vélo…');
    importWithRetry(() => import('../world/garage3d'), { autoReload: false })
      .then(({ createGarage }) => createGarage(canvas.current!, { jersey: jerseyRef.current, look: lookRef.current, realistic }))
      .then((x) => {
        if (cancelled) return x.dispose();
        g.current = x;
        setMsg(null);
      })
      .catch(() => !cancelled && setMsg('Aperçu 3D indisponible.'));
    return () => {
      cancelled = true;
      g.current?.dispose();
      g.current = null;
    };
  }, [active, realistic]);
  useEffect(() => g.current?.setJersey(profile.color), [profile.color]);
  useEffect(() => g.current?.setLook(look), [look]);
  useEffect(() => setName(profile.name), [profile.name]);

  return (
    <div className="garage">
      <div className="garage-stage">
        <canvas ref={canvas} className="garage-canvas" aria-label="Aperçu de ton cycliste" />
        {msg && <div className="garage-msg">{msg}</div>}
      </div>
      <section className="card garage-panel">
        <h2 className="section-label">Ton cycliste</h2>
        <div className="garage-row">
          <label className="garage-label" htmlFor="garage-name">Nom</label>
          <input id="garage-name" className="text" value={name} maxLength={20}
            onChange={(e) => setName(e.target.value)} onBlur={() => onProfile({ name: name.trim() || 'Cycliste' })}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
        </div>
        <Swatches label="Maillot" colors={COLORS} value={profile.color} onPick={(c) => onProfile({ color: c })} />
        <Swatches label="Cadre" colors={FRAME_COLORS} value={look.frame} onPick={(c) => onLook({ ...look, frame: c })} />
        <Swatches label="Casque" colors={HELMET_COLORS} value={look.helmet} onPick={(c) => onLook({ ...look, helmet: c })} />
        <Swatches label="Teint" colors={SKIN_TONES} value={look.skin} onPick={(c) => onLook({ ...look, skin: c })} />
        <p className="muted small">Le maillot est aussi ta couleur pour les autres en ligne.{realistic ? '' : ' Le cycliste réaliste s’affiche en qualité Photo (Réglages).'}</p>
      </section>
    </div>
  );
}
