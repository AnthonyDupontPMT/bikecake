import { useEffect, useState } from 'react';
import { summarize, type Ride } from '../ride/recorder';
import { saveFitFile } from '../ride/share';
import { disconnectStrava, finishStravaLogin, loadTokens, startStravaLogin, stravaConfig, uploadRide } from '../ride/strava';
import { fmtDuration } from './RidePanel';

interface Props {
  rides: Ride[];
  finished: Ride | null;
  onUpdate: (r: Ride) => void;
  onDelete: (id: string) => void;
  onCloseSummary: () => void;
  onUploaded: () => void;
  onLog: (level: 'info' | 'warn' | 'error', msg: string) => void;
}

type Status = { id: string; kind: 'busy' | 'ok' | 'err'; msg: string } | null;

/** Bilan de la dernière sortie, historique, export FIT et envoi à Strava. */
export function RidesCard({ rides, finished, onUpdate, onDelete, onCloseSummary, onUploaded, onLog }: Props) {
  const [cfg, setCfg] = useState<{ enabled: boolean; clientId?: string } | null>(null);
  const [tokens, setTokens] = useState(loadTokens);
  const [status, setStatus] = useState<Status>(null);
  const [armedDelete, setArmedDelete] = useState<string | null>(null);

  useEffect(() => {
    void stravaConfig().then(setCfg);
    void finishStravaLogin().then((r) => {
      if (!r) return;
      if (r.ok) {
        setTokens(loadTokens());
        onLog('info', 'Strava connecté.');
      } else {
        onLog('error', `Connexion Strava : ${r.message}`);
        setStatus({ id: 'strava', kind: 'err', msg: `Connexion Strava impossible : ${r.message}` });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = async (ride: Ride) => {
    setStatus({ id: ride.id, kind: 'busy', msg: 'Préparation…' });
    try {
      const activityId = await uploadRide(ride, (msg) => setStatus({ id: ride.id, kind: 'busy', msg }));
      onUpdate({ ...ride, stravaActivityId: activityId });
      setStatus({ id: ride.id, kind: 'ok', msg: 'Sur Strava !' });
      onLog('info', `Sortie envoyée à Strava (activité ${activityId}).`);
      onUploaded();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus({ id: ride.id, kind: 'err', msg });
      onLog('error', `Envoi Strava : ${msg}`);
      setTokens(loadTokens());
    }
  };

  const download = async (ride: Ride) => {
    try {
      const how = await saveFitFile(ride);
      if (how !== 'cancelled') setStatus({ id: ride.id, kind: 'ok', msg: how === 'shared' ? 'Fichier partagé' : 'Fichier FIT téléchargé' });
    } catch (err) {
      setStatus({ id: ride.id, kind: 'err', msg: `Export impossible : ${err instanceof Error ? err.message : String(err)}` });
    }
  };

  const actions = (ride: Ride) => (
    <div className="row">
      {ride.stravaActivityId ? (
        <a className="btn small" href={`https://www.strava.com/activities/${ride.stravaActivityId}`} target="_blank" rel="noreferrer">Voir sur Strava</a>
      ) : tokens ? (
        <button className="btn small primary" disabled={status?.id === ride.id && status.kind === 'busy'} onClick={() => send(ride)}>Envoyer à Strava</button>
      ) : null}
      <button className="btn small ghost" onClick={() => download(ride)}>Fichier FIT</button>
      <button className="link" onClick={() => (armedDelete === ride.id ? (onDelete(ride.id), setArmedDelete(null)) : setArmedDelete(ride.id))} onBlur={() => setArmedDelete(null)}>
        {armedDelete === ride.id ? 'Toucher encore pour supprimer' : 'Supprimer'}
      </button>
      {status?.id === ride.id && <span className={`chip ${status.kind === 'err' ? 'chip-err' : 'chip-ok'}`}>{status.msg}</span>}
    </div>
  );

  const stravaLine = !cfg ? null : !cfg.enabled ? (
    <p className="muted small">Strava pas encore configuré sur le serveur (voir le README). En attendant : « Fichier FIT », puis strava.com → Téléverser.</p>
  ) : tokens ? (
    <p className="muted small">
      Strava connecté{tokens.athlete?.firstname ? ` (${tokens.athlete.firstname})` : ''}.{' '}
      <button className="link" onClick={() => { disconnectStrava(); setTokens(null); }}>Déconnecter</button>
    </p>
  ) : (
    <div className="row">
      <button className="btn strava" onClick={() => cfg.clientId && startStravaLogin(cfg.clientId)}>Connecter Strava</button>
    </div>
  );

  const fs = finished ? summarize(finished) : null;
  return (
    <section className="card rides">
      <header>
        <h2>Mes sorties</h2>
        <span className="muted small">{rides.length} enregistrée{rides.length > 1 ? 's' : ''}</span>
      </header>
      {stravaLine}
      {status?.id === 'strava' && <div className="error">{status.msg}</div>}

      {finished && fs && (
        <div className="summary">
          <div className="summary-head">
            <strong>Bravo, sortie terminée !</strong>
            <button className="link" onClick={onCloseSummary}>Fermer</button>
          </div>
          <label className="small muted" htmlFor="ride-name">Nom de la sortie</label>
          <input id="ride-name" className="text" value={finished.name} maxLength={120} onChange={(e) => onUpdate({ ...finished, name: e.target.value })} />
          <div className="ride-stats">
            <div><span className="muted small">Durée</span><strong className="num">{fmtDuration(fs.movingS)}</strong></div>
            <div><span className="muted small">Distance</span><strong className="num">{(fs.distanceM / 1000).toFixed(2)} km</strong></div>
            <div><span className="muted small">Puiss. moy. / max</span><strong className="num">{fs.avgPowerW !== undefined ? `${Math.round(fs.avgPowerW)} / ${fs.maxPowerW}` : '—'} W</strong></div>
            <div><span className="muted small">Travail</span><strong className="num">{Math.round(fs.workKj)} kJ</strong></div>
            <div><span className="muted small">Vitesse moy.</span><strong className="num">{(fs.avgSpeedMs * 3.6).toFixed(1)} km/h</strong></div>
            <div><span className="muted small">Dénivelé</span><strong className="num">{Math.round(fs.climbM)} m</strong></div>
            {fs.avgHr !== undefined && <div><span className="muted small">FC moy. / max</span><strong className="num">{Math.round(fs.avgHr)} / {fs.maxHr}</strong></div>}
          </div>
          {actions(finished)}
        </div>
      )}

      <ul className="ride-list">
        {rides.filter((r) => r.id !== finished?.id).map((r) => {
          const s = summarize(r);
          return (
            <li key={r.id}>
              <div>
                <strong>{r.name}</strong>
                <div className="muted small">
                  {new Date(r.startedAt).toLocaleString('fr-CA', { dateStyle: 'medium', timeStyle: 'short' })} · {fmtDuration(s.movingS)} · {(s.distanceM / 1000).toFixed(1)} km
                  {s.avgPowerW !== undefined && ` · ${Math.round(s.avgPowerW)} W`}
                </div>
              </div>
              {actions(r)}
            </li>
          );
        })}
        {rides.length === 0 && <li className="muted small">Aucune sortie pour l’instant. Démarrez-en une !</li>}
      </ul>
    </section>
  );
}
