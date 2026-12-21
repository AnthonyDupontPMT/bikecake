import { useEffect, useRef, useState } from 'react';
import { COLORS } from '../../worker/roomCore';
import type { Profile } from '../online/client';
import { BIKES, FRAME_COLORS, HELMETS, HELMET_COLORS, SHORTS_COLORS, SKIN_TONES, SOCKS_COLORS, WHEELS, type Look } from '../look';
import { createGarage, type Garage as Garage3D } from '../world/garage3d';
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

/** Choix d'un modèle : grandes pastilles (nom, et une ligne d'explication pour le modèle choisi). */
function Choice<T extends string>({ label, items, value, onPick }: { label: string; items: { id: T; name: string; desc?: string }[]; value: T; onPick: (v: T) => void }) {
  const cur = items.find((i) => i.id === value);
  return (
    <div className="garage-row">
      <span className="garage-label">{label}</span>
      <div>
        <span className="choices" role="radiogroup" aria-label={label}>
          {items.map((i) => (
            <button key={i.id} role="radio" aria-checked={value === i.id} className={`choice${value === i.id ? ' on' : ''}`} onClick={() => onPick(i.id)}>{i.name}</button>
          ))}
        </span>
        {cur?.desc && <div className="muted small choice-desc">{cur.desc}</div>}
      </div>
    </div>
  );
}

/** Garage : son cycliste en 3D sur un plateau, et son apparence. */
export function Garage({ profile, onProfile, look, onLook, realistic, active, nameLocked }: Props & { nameLocked?: boolean }) {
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
    Promise.resolve()
      .then(() => createGarage(canvas.current!, { jersey: jerseyRef.current, look: lookRef.current, realistic }))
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
      <div className="garage-panels">
      <section className="card garage-panel">
        <h2 className="section-label">Ton vélo</h2>
        <Choice label="Modèle" items={BIKES} value={look.bike} onPick={(v) => onLook({ ...look, bike: v })} />
        <Choice label="Roues" items={WHEELS} value={look.wheels} onPick={(v) => onLook({ ...look, wheels: v })} />
        <Swatches label="Cadre" colors={FRAME_COLORS} value={look.frame} onPick={(c) => onLook({ ...look, frame: c })} />
      </section>
      <section className="card garage-panel">
        <h2 className="section-label">Ton cycliste</h2>
        <div className="garage-row">
          <label className="garage-label" htmlFor="garage-name">Nom</label>
          <input id="garage-name" className="text" value={name} maxLength={20} readOnly={!!nameLocked} title={nameLocked ? 'Nom du compte : Profil → Compte pour le changer' : undefined}
            onChange={(e) => setName(e.target.value)} onBlur={() => onProfile({ name: name.trim() || 'Cycliste' })}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
        </div>
        <Swatches label="Maillot" colors={COLORS} value={profile.color} onPick={(c) => onProfile({ color: c })} />
        <Choice label="Casque" items={HELMETS} value={look.helmetModel} onPick={(v) => onLook({ ...look, helmetModel: v })} />
        <Swatches label="Couleur du casque" colors={HELMET_COLORS} value={look.helmet} onPick={(c) => onLook({ ...look, helmet: c })} />
        <Choice label="Lunettes" items={[{ id: 'on', name: 'Avec' }, { id: 'off', name: 'Sans' }]} value={look.glasses ? 'on' : 'off'} onPick={(v) => onLook({ ...look, glasses: v === 'on' })} />
        <Swatches label="Cuissard" colors={SHORTS_COLORS} value={look.shorts} onPick={(c) => onLook({ ...look, shorts: c })} />
        <Swatches label="Chaussettes" colors={SOCKS_COLORS} value={look.socks} onPick={(c) => onLook({ ...look, socks: c })} />
        <Swatches label="Teint" colors={SKIN_TONES} value={look.skin} onPick={(c) => onLook({ ...look, skin: c })} />
        <p className="muted small">Le maillot est aussi ta couleur pour les autres en ligne.{realistic ? '' : ' Le cycliste réaliste s’affiche en qualité Photo (Réglages).'}</p>
      </section>
      </div>
    </div>
  );
}
