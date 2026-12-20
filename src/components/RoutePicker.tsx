import { useMemo, useRef, useState } from 'react';
import { WORLDS, climbPerLap, routeLength, worldOf, type Route } from '../ride/route';
import { Track } from '../world/track';
import { loadPbs } from '../ride/segments';
import { fmtDuration } from './RidePanel';
import { WorldArt } from './WorldArt';

interface Props {
  routes: Route[];
  selectedId: string;
  locked: boolean;
  onSelect: (id: string) => void;
  onImport: (f: File) => Promise<Route>;
  onRemove: (id: string) => void;
  /** Bouton sur chaque route (lancement d'une sortie) ; sans lui : « Choisir » et la route choisie marquée. */
  pickLabel?: string;
}

/** Petit plan de la route (vue de dessus) et son profil. */
export function MiniMap({ route }: { route: Route }) {
  const { path, prof } = useMemo(() => {
    const t = new Track(route, 600);
    const pts = t.samples(200);
    const xs = pts.map((p) => p.x);
    const zs = pts.map((p) => p.z);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const s = 76 / Math.max(maxX - minX, maxZ - minZ, 1);
    const ox = (80 - (maxX - minX) * s) / 2, oz = (80 - (maxZ - minZ) * s) / 2;
    const path = pts.map((p, i) => `${i ? 'L' : 'M'}${(ox + (p.x - minX) * s).toFixed(1)},${(oz + (p.z - minZ) * s).toFixed(1)}`).join('') + (t.closed ? 'Z' : '');
    const L = routeLength(route);
    const els = route.points.map((p) => p[1]);
    const lo = Math.min(...els), hi = Math.max(...els, lo + 20);
    const prof = route.points.filter((_, i, a) => a.length < 300 || i % Math.ceil(a.length / 300) === 0 || i === a.length - 1)
      .map(([d, e]) => `${((d / L) * 160).toFixed(1)},${(40 - ((e - lo) / (hi - lo)) * 36).toFixed(1)}`).join(' ');
    return { path, prof };
  }, [route]);
  return (
    <div className="mini">
      <svg viewBox="0 0 80 80" className="mini-map" aria-hidden="true"><path d={path} fill="none" stroke="var(--cream)" strokeWidth="2.2" strokeLinejoin="round" /></svg>
      <svg viewBox="0 0 160 42" preserveAspectRatio="none" className="mini-prof" aria-hidden="true">
        <polygon points={`0,42 ${prof} 160,42`} fill="var(--berry)" opacity=".35" />
        <polyline points={prof} fill="none" stroke="var(--berry)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

/** Choix du parcours, import GPX, segments et records. */
export function RoutePicker({ routes, selectedId, locked, onSelect, onImport, onRemove, pickLabel }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const pbs = loadPbs();

  const onFile = async (f?: File) => {
    if (!f) return;
    try {
      const r = await onImport(f);
      setMsg({ ok: true, text: `« ${r.name} » importée : ${(routeLength(r) / 1000).toFixed(1)} km, +${Math.round(climbPerLap(r))} m${r.segments?.length ? `, segment « ${r.segments[0].name} »` : ''}.` });
    } catch (err) {
      setMsg({ ok: false, text: `Import impossible : ${err instanceof Error ? err.message : String(err)}` });
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const item = (r: Route) => (
        <li key={r.id} className={r.id === selectedId ? 'selected' : ''}>
          <MiniMap route={r} />
          <div className="route-info">
            <strong>{r.name}</strong>
            <span className="muted small">
              {(routeLength(r) / 1000).toFixed(1)} km · +{Math.round(climbPerLap(r))} m · {r.loop === false ? 'aller simple' : 'boucle'}{r.source === 'gpx' ? ' · GPX' : ''}
            </span>
            {r.description && <span className="muted small">{r.description}</span>}
            {(r.segments ?? []).map((s) => {
              const pb = pbs[`${r.id}:${s.id}`]?.timeS;
              return (
                <span key={s.id} className="small seg">
                  ⏱ {s.name} ({((s.endM - s.startM) / 1000).toFixed(1)} km) · {pb !== undefined ? <>record <b className="num">{fmtDuration(pb)}</b></> : 'pas encore de record'}
                </span>
              );
            })}
            <div className="row">
              {pickLabel ? (
                <button className="btn small primary" disabled={locked} onClick={() => onSelect(r.id)} aria-label={`${pickLabel} : ${r.name}`}>{pickLabel}</button>
              ) : r.id === selectedId ? (
                <span className="chip chip-ok">Choisie</span>
              ) : (
                <button className="btn small primary" disabled={locked} onClick={() => onSelect(r.id)}>Choisir</button>
              )}
              {r.source === 'gpx' && (
                <button className="link" onClick={() => (armed === r.id ? (onRemove(r.id), setArmed(null)) : setArmed(r.id))} onBlur={() => setArmed(null)}>
                  {armed === r.id ? 'Toucher encore pour supprimer' : 'Supprimer'}
                </button>
              )}
            </div>
          </div>
        </li>
  );
  // Les routes par monde ; les routes importées (GPX) à part
  const groups = [
    ...WORLDS.map((w) => ({ ...w, routes: routes.filter((r) => r.source !== 'gpx' && worldOf(r) === w.id) })),
    { id: 'gpx', name: 'Tes routes', desc: 'Importées en GPX, avec leur vrai relief alentour.', routes: routes.filter((r) => r.source === 'gpx') },
  ].filter((g) => g.routes.length);

  return (
    <section className="card routes">
      <header>
        <h2>Parcours</h2>
        {locked && <span className="muted small">Terminez la sortie pour changer de route</span>}
      </header>
      {groups.length > 1 && (
        <div className="world-cards" role="list" aria-label="Mondes">
          {groups.map((g) => (
            <button key={g.id} role="listitem" className={`world-card-btn world-${g.id}`} aria-label={`Monde ${g.name}`}
              onClick={() => document.getElementById(`monde-${g.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
              <WorldArt world={g.id as never} />
              <span className="wc-name">{g.name}</span>
              <span className="wc-count">{g.routes.length} route{g.routes.length > 1 ? 's' : ''}</span>
            </button>
          ))}
        </div>
      )}
      {groups.map((g) => (
        <div key={g.id} id={`monde-${g.id}`} className={`world-group world-${g.id}`}>
          <h3 className="world-name">{g.name}</h3>
          <p className="muted small world-desc">{g.desc}</p>
          <ul className="route-list">
            {g.routes.map(item)}
          </ul>
        </div>
      ))}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn small" onClick={() => fileRef.current?.click()}>Importer une route GPX</button>
        <input ref={fileRef} type="file" accept=".gpx,application/gpx+xml,application/xml,text/xml" hidden aria-label="Fichier GPX" onChange={(e) => onFile(e.target.files?.[0])} />
        <span className="muted small">Strava, Komoot, RideWithGPS… : exportez la route en GPX.</span>
      </div>
      {msg && <div className={msg.ok ? 'hint' : 'error'} style={{ marginTop: 10 }}>{msg.text}</div>}
    </section>
  );
}
