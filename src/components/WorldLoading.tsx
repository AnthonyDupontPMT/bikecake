import { useEffect, useState } from 'react';
import type { Route } from '../ride/route';
import { WORLDS, climbPerLap, routeLength, worldOf } from '../ride/route';
import { getWorld3DState, onWorld3DState, type World3DState } from '../world/status';
import { MiniMap } from './RoutePicker';

export interface LaunchInfo {
  /** ex. « Solo · Balade » */
  mode: string;
  /** ex. « Séance Seuil 5 × 5 » */
  detail?: string;
  online?: boolean;
}

interface Props {
  launch: LaunchInfo;
  route: Route;
  trainer: { connected: boolean; label: string; connecting: boolean };
  online?: { status: string; riders: number } | null;
  onConnect: () => void;
  onDemo: () => void;
  onGo: () => void;
  onCancel: () => void;
}

const TIPS = [
  'Les arches que tu vois sur la route ne sont visibles que par toi : prochain bloc, kilomètres, arrivée.',
  'Dans la roue d’un autre cycliste, tu économises jusqu’à un tiers de ton effort.',
  'La pente se sent dans les jambes : le trainer durcit dans les montées.',
  'Chaque 350 kJ, c’est une part de gâteau brûlée. Et de l’XP pour monter de niveau.',
  'Sur iPhone et iPad, le Zwift Click passe les vitesses avec + et −.',
];

/** Écran de chargement du monde : la route, la 3D qui se prépare, le trainer, puis « C'est parti ». */
export function WorldLoading(p: Props) {
  const [w, setW] = useState<World3DState>(getWorld3DState);
  const [since] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  useEffect(() => onWorld3DState(setW), []);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const worldOk = w.state === 'ok';
  const worldFailed = w.state === 'error';
  const onlineOk = !p.online || p.online.status === 'online';
  const ready = (worldOk || worldFailed) && p.trainer.connected && onlineOk;
  // Tout est prêt : on part tout seul après un court instant (le temps de lire la route)
  const autoIn = ready ? Math.max(0, 2500 - (now - since)) : null;
  useEffect(() => {
    if (ready && autoIn === 0) p.onGo();
  }, [ready, autoIn]); // eslint-disable-line react-hooks/exhaustive-deps

  const L = routeLength(p.route);
  const step = (ok: boolean, wait: boolean, label: string, detail: string) => (
    <li className={ok ? 'ok' : wait ? 'wait' : 'todo'}>
      <i aria-hidden="true">{ok ? '✓' : wait ? '' : '•'}</i>
      <span><b>{label}</b><span className="muted small"> · {detail}</span></span>
    </li>
  );
  return (
    <div className="world-loading" role="dialog" aria-modal="true" aria-label="Chargement du monde">
      <div className="wl-card">
        <div className="wl-mode">{p.launch.mode}</div>
        <h2 className="wl-route">{p.route.name}</h2>
        <div className="wl-facts muted">
          {p.route.source === 'gpx' ? 'Ta route' : WORLDS.find((w) => w.id === worldOf(p.route))?.name} · {(L / 1000).toFixed(1)} km · +{Math.round(climbPerLap(p.route))} m{p.launch.detail ? ` · ${p.launch.detail}` : ''}
        </div>
        <MiniMap route={p.route} />
        <ul className="wl-steps">
          {step(worldOk, w.state === 'loading' || w.state === 'inactive', 'Monde 3D',
            worldOk ? 'prêt' : worldFailed ? 'indisponible sur cet appareil (tu peux rouler quand même)' : w.state === 'loading' ? `${w.step || 'chargement'}…` : 'chargement…')}
          {step(p.trainer.connected, p.trainer.connecting, 'Home trainer', p.trainer.connected ? p.trainer.label : p.trainer.connecting ? 'connexion…' : 'à connecter')}
          {p.online && step(p.online.status === 'online', p.online.status !== 'error', 'En ligne',
            p.online.status === 'online' ? `${p.online.riders + 1} cycliste${p.online.riders ? 's' : ''} sur la route` : p.online.status === 'error' ? 'connexion impossible' : 'connexion…')}
        </ul>
        {!p.trainer.connected && !p.trainer.connecting && (
          <div className="row wl-connect">
            <button className="btn primary" onClick={p.onConnect}>Connecter le trainer</button>
            <button className="btn ghost" onClick={p.onDemo}>Mode démo</button>
          </div>
        )}
        <div className="wl-bar" aria-hidden="true"><span className={ready ? 'full' : ''} /></div>
        <div className="row wl-actions">
          <button className="btn ghost" onClick={p.onCancel}>Annuler</button>
          <button className="btn primary big" onClick={p.onGo} disabled={!worldOk && !worldFailed && now - since < 20_000}>
            {ready ? `C’est parti${autoIn ? ` (${Math.ceil(autoIn / 1000)})` : ''}` : p.trainer.connected ? 'C’est parti' : 'Continuer sans trainer'}
          </button>
        </div>
        <p className="wl-tip muted small">💡 {tip}</p>
      </div>
    </div>
  );
}
