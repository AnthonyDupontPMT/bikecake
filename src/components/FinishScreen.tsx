import { useEffect, useMemo, useState } from 'react';
import type { Achievement } from '../game/achievements';
import { levelFor } from '../game/achievements';
import type { RideSummary } from '../ride/recorder';
import { fmtDuration } from './RidePanel';

export interface FinishInfo {
  name: string;
  summary: RideSummary;
  xpBefore: number;
  xpAfter: number;
  slicesBefore: number;
  slicesAfter: number;
  achievements: Achievement[];
  race?: { position: number; of: number; name: string } | null;
  workout?: { name: string; completed: boolean; ftpEstimate?: number } | null;
  segmentPbs?: string[];
}

const ordinal = (n: number) => (n === 1 ? '1er' : `${n}e`);

function headline(f: FinishInfo): { title: string; sub: string } {
  if (f.race) {
    const p = f.race.position;
    return p === 1 ? { title: 'Victoire !', sub: `${f.race.name} · 1er sur ${f.race.of}` }
      : p <= 3 ? { title: 'Sur le podium !', sub: `${f.race.name} · ${ordinal(p)} sur ${f.race.of}` }
        : { title: 'Course terminée', sub: `${f.race.name} · ${ordinal(p)} sur ${f.race.of}` };
  }
  if (f.workout) {
    if (f.workout.ftpEstimate !== undefined) return { title: 'Test FTP terminé', sub: `FTP estimée : ${f.workout.ftpEstimate} W` };
    return f.workout.completed ? { title: 'Séance réussie !', sub: f.workout.name } : { title: 'Séance terminée', sub: f.workout.name };
  }
  const km = f.summary.distanceM / 1000;
  return { title: km >= 20 ? 'Belle sortie !' : km >= 5 ? 'Bien roulé !' : 'Sortie terminée', sub: f.name };
}

/** Fin de sortie : ce qu'on a fait, ce qu'on a gagné (XP, niveau, parts de gâteau, succès). */
export function FinishScreen({ info, onClose, onRides, onResults, onAdoptFtp, ftp }: { info: FinishInfo; onClose: () => void; onRides: () => void; onResults?: () => void; onAdoptFtp?: (w: number) => void; ftp?: number }) {
  const [adopted, setAdopted] = useState(false);
  const before = levelFor(info.xpBefore);
  const after = levelFor(info.xpAfter);
  const levelUp = after.index > before.index;
  const gained = Math.max(0, info.xpAfter - info.xpBefore);
  const slices = Math.max(0, info.slicesAfter - info.slicesBefore);
  const [shown, setShown] = useState(0);
  // L'XP gagnée défile (1,2 s), la barre se remplit
  useEffect(() => {
    if (!gained) return;
    const t0 = performance.now();
    let raf = 0;
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / 1200);
      setShown(Math.round(gained * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [gained]);
  const progress = levelFor(info.xpBefore + shown);
  const h = headline(info);
  const s = info.summary;
  const confetti = useMemo(() => Array.from({ length: 36 }, (_, i) => ({
    left: (i * 37) % 100, delay: (i % 9) * 0.18, color: ['#ff5d8f', '#ffb347', '#4fd1a5', '#6cb8ff', '#7a5cff', '#f0c987'][i % 6], rot: (i * 53) % 360,
  })), []);
  return (
    <div className="finish-back" role="dialog" aria-modal="true" aria-label="Sortie terminée">
      <div className="confetti" aria-hidden="true">
        {confetti.map((c, i) => <i key={i} style={{ left: `${c.left}%`, animationDelay: `${c.delay}s`, background: c.color, transform: `rotate(${c.rot}deg)` }} />)}
      </div>
      <div className="finish">
        <div className="finish-medal" aria-hidden="true">{info.race && info.race.position <= 3 ? ['🥇', '🥈', '🥉'][info.race.position - 1] : '🎂'}</div>
        <h2 className="finish-title">{h.title}</h2>
        <p className="finish-sub muted">{h.sub}</p>

        <div className="finish-stats">
          <div><b className="num">{(s.distanceM / 1000).toFixed(1)}</b><span>km</span></div>
          <div><b className="num">{fmtDuration(s.movingS)}</b><span>durée</span></div>
          <div><b className="num">{s.avgPowerW !== undefined ? Math.round(s.avgPowerW) : '—'}</b><span>W moy.</span></div>
          <div><b className="num">{Math.round(s.climbM)}</b><span>m D+</span></div>
          <div><b className="num">{Math.round(s.workKj)}</b><span>kJ</span></div>
        </div>

        <div className="finish-xp">
          <div className="finish-xp-head">
            <span className="finish-gain">+{shown} XP</span>
            <span className="muted small">Niveau {progress.index} · {progress.name}</span>
          </div>
          <div className="xpbar big" role="progressbar" aria-label="Expérience" aria-valuenow={Math.round(progress.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${progress.progress * 100}%` }} />
          </div>
          {levelUp && shown === gained && <div className="finish-levelup" role="status">Niveau supérieur : {after.name} !</div>}
          {slices >= 0.05 && <div className="finish-slices">🍰 {slices.toFixed(1)} part{slices >= 2 ? 's' : ''} de gâteau brûlée{slices >= 2 ? 's' : ''}</div>}
        </div>

        {(info.achievements.length > 0 || (info.segmentPbs?.length ?? 0) > 0) && (
          <ul className="finish-badges">
            {info.achievements.map((a) => <li key={a.id}><b>{a.title}</b><span className="xp">+{a.xp}</span></li>)}
            {info.segmentPbs?.map((n) => <li key={n} className="pb"><b>Record · {n}</b></li>)}
          </ul>
        )}

        {info.workout?.ftpEstimate !== undefined && onAdoptFtp && (
          <div className="finish-ftp">
            {adopted || ftp === info.workout.ftpEstimate
              ? <span role="status">Nouvelle FTP : <b className="num">{info.workout.ftpEstimate} W</b> ✓</span>
              : <button className="btn primary" onClick={() => { onAdoptFtp(info.workout!.ftpEstimate!); setAdopted(true); }}>Adopter cette FTP ({info.workout.ftpEstimate} W{ftp ? `, actuelle : ${ftp} W` : ''})</button>}
          </div>
        )}

        <div className="row finish-actions">
          {info.race && onResults && <button className="btn ghost" onClick={onResults}>Classement complet</button>}
          <button className="btn ghost" onClick={onRides}>Voir mes sorties</button>
          <button className="btn primary big" onClick={onClose}>Retour à l’accueil</button>
        </div>
      </div>
    </div>
  );
}
