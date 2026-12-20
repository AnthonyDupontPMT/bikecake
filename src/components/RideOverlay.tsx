import type { Route } from '../ride/route';
import { RoutePlot } from './RoutePlot';

export interface NearRider {
  id: string;
  name: string;
  color: string;
  /** Écart en mètres : positif devant moi, négatif derrière. */
  gapM: number;
  detail?: string;
  me?: boolean;
}

export interface OverlayWorkout {
  name: string;
  targetW: number | null;
  stepLeftS: number;
  nextW: number | null;
  hasNext: boolean;
  progress: number;
}

interface Props {
  route: Route;
  distanceM: number;
  gradePct: number;
  riders: NearRider[];
  speedMs: number;
  workout: OverlayWorkout | null;
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`;

/** Tableau de bord de la vue de jeu : profil de la route, cyclistes autour de moi, séance en cours. */
export function RideOverlay({ route, distanceM, gradePct, riders, speedMs, workout }: Props) {
  const gapText = (r: NearRider) => {
    if (r.me) return 'toi';
    const v = Math.max(speedMs, 3);
    const a = Math.abs(r.gapM);
    if (a < 2) return 'à côté';
    return `${r.gapM > 0 ? '+' : '−'}${a < 400 ? `${Math.round(a / v)} s` : `${(a / 1000).toFixed(1)} km`}`;
  };
  return (
    <>
      <div className="ov ov-profile" aria-label="Profil de la route">
        <RoutePlot route={route} distanceM={distanceM} gradePct={gradePct} />
      </div>
      {riders.length > 1 && (
        <ol className="ov ov-riders" aria-label="Cyclistes autour de toi">
          {riders.map((r) => (
            <li key={r.id} className={r.me ? 'me' : r.gapM > 0 ? 'ahead' : 'behind'}>
              <i style={{ background: r.color }} />
              <span className="ov-name">{r.name}</span>
              <span className="ov-gap num">{gapText(r)}</span>
              {r.detail && !r.me ? <span className="ov-detail">{r.detail}</span> : null}
            </li>
          ))}
        </ol>
      )}
      {workout && (
        <div className="ov ov-workout" role="status" aria-label="Séance en cours">
          <div className="ov-wo-now">
            <span className="ov-wo-target num">{workout.targetW !== null ? `${workout.targetW} W` : 'Roue libre'}</span>
            <span className="ov-wo-left num">{fmt(workout.stepLeftS)}</span>
          </div>
          <div className="ov-wo-next">{workout.hasNext ? <>Ensuite : <b className="num">{workout.nextW !== null ? `${workout.nextW} W` : 'roue libre'}</b></> : 'Dernier bloc'} · {workout.name}</div>
          <div className="ov-wo-bar"><span style={{ width: `${Math.round(workout.progress * 100)}%` }} /></div>
        </div>
      )}
    </>
  );
}
