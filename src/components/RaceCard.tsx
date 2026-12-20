import { useState } from 'react';
import { CATEGORIES, categoryFromFtp } from '../race/categories';
import { nextScheduledStart, type RaceRecord, type Standing } from '../race/race';
import type { RaceSession } from '../hooks/useRace';
import type { OnlineRace } from '../online/client';
import { fmtDuration } from './RidePanel';

interface Props {
  session: RaceSession | null;
  live: Standing[];
  last: RaceRecord | null;
  history: RaceRecord[];
  routeName: string;
  routeLengthM: number;
  routeMode: boolean;
  connected: boolean;
  ftp: number;
  weightKg: number;
  online: { kind: 'route' | 'group'; status: string } | null;
  onlineRace: OnlineRace | null;
  optOut: string | null;
  notice: string | null;
  clockOffset: number;
  onSolo: (laps: number, wkg: number, count: number) => void;
  onAnnounce: (laps: number, startAt: number, name: string) => void;
  onOptOut: (id: string | null) => void;
  onAbandon: () => void;
  onClearLast: () => void;
}

const ordinal = (n: number) => (n === 1 ? '1er' : `${n}e`);
const fmtTime = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = (s % 60).toFixed(1).padStart(4, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};
const clock = (t: number) => new Date(t).toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });

/** Courses : contre des cyclistes virtuels, de groupe, programmées ; classement en direct ; résultats. */
export function RaceCard(p: Props) {
  const mine = categoryFromFtp(p.ftp, p.weightKg);
  const [level, setLevel] = useState<string>('mine');
  const [laps, setLaps] = useState(1);
  const [delay, setDelay] = useState(60);
  const [shown, setShown] = useState<string | null>(null);
  const now = Date.now();
  const wkgFor = (id: string) => (id === 'mine' ? Math.max(1.5, Math.min(5.5, p.ftp / p.weightKg * 0.88)) : { A: 4.3, B: 3.5, C: 2.8, D: 2.1 }[id] ?? 3);
  const s = p.session;
  const lapsForSched = Math.max(1, Math.round(20_000 / p.routeLengthM));

  if (s) {
    const me = p.live.find((x) => x.isMe);
    const lap = me ? Math.min(s.laps, Math.floor(me.d / p.routeLengthM) + 1) : 1;
    return (
      <section className="card race racing">
        <header>
          <h2>{s.name}</h2>
          <span className="muted small">{s.laps} tour{s.laps > 1 ? 's' : ''} · {(s.distanceM / 1000).toFixed(1)} km</span>
        </header>
        {s.state === 'countdown' ? (
          <div className="countdown">
            <div className="muted small">Dans le sas : départ dans</div>
            <div className="num big-count">{Math.max(0, Math.ceil((s.startAt - now) / 1000))}</div>
            <div className="muted small">{s.bots.length ? `${s.bots.length} adversaires sur la ligne` : 'Pédalez : le départ est lancé'}</div>
          </div>
        ) : (
          <>
            <div className="race-head">
              <span className="num pos">{me ? ordinal(me.position) : '–'}<small> / {p.live.length}</small></span>
              <span className="muted">tour {lap}/{s.laps} · reste {me ? ((s.distanceM - me.d) / 1000).toFixed(2) : '–'} km</span>
            </div>
            <ol className="standings">
              {p.live.slice(0, 10).concat(me && me.position > 10 ? [me] : []).map((x) => (
                <li key={x.id} className={x.isMe ? 'me' : ''}>
                  <span className="num">{x.position}</span>
                  <i style={{ background: x.color }} />
                  <span>{x.isMe ? `${x.name} (vous)` : x.name}{x.isBot ? <span className="muted small"> · virtuel</span> : null}</span>
                  <span className="num muted">{x.timeS !== undefined ? `arrivé ${fmtTime(x.timeS)}` : x.position === 1 ? 'en tête' : `+${Math.round(x.gapS)} s`}</span>
                </li>
              ))}
            </ol>
          </>
        )}
        <button className="link" onClick={p.onAbandon}>Abandonner</button>
      </section>
    );
  }

  const results = p.last ?? (shown ? p.history.find((h) => h.id === shown) ?? null : null);
  const upcoming = p.onlineRace && p.onlineRace.startAt > now - 5000 ? p.onlineRace : null;
  const sched = p.online?.kind === 'route' ? nextScheduledStart(now + p.clockOffset) - p.clockOffset : null;

  return (
    <section className="card race">
      <header>
        <h2>Courses</h2>
        <span className="muted small">Votre catégorie : {mine.name} ({(p.ftp / p.weightKg).toFixed(1)} W/kg)</span>
      </header>
      {p.notice && <div className="error">{p.notice}</div>}

      {results && (
        <div className="summary">
          <div className="summary-head">
            <strong>{results.name}</strong>
            <button className="link" onClick={() => (p.last ? p.onClearLast() : setShown(null))}>Fermer</button>
          </div>
          <div className="muted small">{results.routeName} · {(results.distanceM / 1000).toFixed(1)} km · {new Date(results.startAt).toLocaleString('fr-CA', { dateStyle: 'medium', timeStyle: 'short' })}{results.kind === 'online' ? ' · en ligne' : ''}</div>
          <table className="results">
            <thead><tr><th>#</th><th>Cycliste</th><th>Temps</th><th>W</th><th>W/kg</th><th>Cat.</th></tr></thead>
            <tbody>
              {results.results.map((r) => (
                <tr key={r.id} className={r.isMe ? 'me' : ''}>
                  <td>{r.position}</td>
                  <td><i style={{ background: r.color }} /> {r.name}{r.isBot ? <span className="muted small"> · virtuel</span> : null}</td>
                  <td className="num">{r.position === 1 ? fmtTime(r.timeS) : `+${fmtTime(r.timeS - results.results[0].timeS)}`}</td>
                  <td className="num">{r.avgW ?? '–'}</td>
                  <td className="num">{r.wkg?.toFixed(1) ?? '–'}</td>
                  <td>{r.category}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {results.kind === 'online' && <p className="muted small">Le classement se complète à mesure que les autres arrivent.</p>}
        </div>
      )}

      {!p.routeMode && <p className="muted small">Passez en mode « Parcours » pour courir.</p>}

      {upcoming && (
        <div className="hint">
          Course « {upcoming.name} » lancée par {upcoming.by} : départ à {clock(upcoming.startAt)} ({upcoming.laps} tour{upcoming.laps > 1 ? 's' : ''}).
          {p.optOut === upcoming.id
            ? <button className="link" onClick={() => p.onOptOut(null)}>Finalement, je cours</button>
            : <button className="link" onClick={() => p.onOptOut(upcoming.id)}>Je ne cours pas</button>}
        </div>
      )}

      {p.routeMode && (
        <div className="race-forms">
          <div className="race-form">
            <strong>Contre des cyclistes virtuels</strong>
            <span className="muted small">Seul, sur « {p.routeName} », contre 7 cyclistes virtuels.</span>
            <div className="row">
              <select value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Niveau des adversaires">
                <option value="mine">À ma mesure ({mine.id})</option>
                {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={laps} onChange={(e) => setLaps(+e.target.value)} aria-label="Nombre de tours">
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} tour{n > 1 ? 's' : ''} · {((n * p.routeLengthM) / 1000).toFixed(0)} km</option>)}
              </select>
              <button className="btn small primary" disabled={!p.connected} onClick={() => p.onSolo(laps, wkgFor(level), 7)}>Prendre le départ</button>
            </div>
          </div>

          {p.online?.kind === 'group' && p.online.status === 'online' && !upcoming && (
            <div className="race-form">
              <strong>Course de groupe</strong>
              <span className="muted small">Tout le groupe s’aligne automatiquement.</span>
              <div className="row">
                <select value={laps} onChange={(e) => setLaps(+e.target.value)} aria-label="Tours de la course de groupe">
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} tour{n > 1 ? 's' : ''}</option>)}
                </select>
                <select value={delay} onChange={(e) => setDelay(+e.target.value)} aria-label="Départ dans">
                  <option value={30}>départ dans 30 s</option>
                  <option value={60}>dans 1 min</option>
                  <option value={120}>dans 2 min</option>
                  <option value={300}>dans 5 min</option>
                </select>
                <button className="btn small primary" disabled={!p.connected} onClick={() => p.onAnnounce(laps, Date.now() + delay * 1000, `Course de groupe · ${p.routeName}`)}>Lancer</button>
              </div>
            </div>
          )}

          {sched && (
            <div className="race-form">
              <strong>Course programmée</strong>
              <span className="muted small">Sur cette route ouverte, toutes les 30 min : la prochaine part à <b>{clock(sched)}</b> ({lapsForSched} tour{lapsForSched > 1 ? 's' : ''}). Restez en ligne pour y prendre part.</span>
            </div>
          )}
        </div>
      )}

      {p.history.length > 0 && (
        <>
          <h3 className="small muted">Mes courses</h3>
          <ul className="race-history">
            {p.history.slice(0, 8).map((h) => {
              const me = h.results.find((r) => r.isMe);
              return (
                <li key={h.id}>
                  <button className="link" onClick={() => setShown(h.id)}>{h.name}</button>
                  <span className="muted small">{new Date(h.startAt).toLocaleDateString('fr-CA')} · {me ? `${ordinal(me.position)} / ${h.results.length} · ${fmtDuration(me.timeS)}` : 'non classé'}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
