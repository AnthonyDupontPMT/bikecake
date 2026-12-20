import { useEffect, useRef, useState } from 'react';
import { stressScore, totalDuration, zoneFor, type Block, type Workout } from '../workout/model';
import type { WorkoutPlayer } from '../workout/player';
import { parseZwo } from '../workout/zwo';
import type { WorkoutResult } from '../hooks/useWorkout';
import { WorkoutProfile } from './WorkoutProfile';
import { fmtDuration } from './RidePanel';

interface Props {
  ftp: number;
  onFtp: (v: number) => void;
  library: Workout[];
  player: WorkoutPlayer | null;
  result: WorkoutResult | null;
  connected: boolean;
  onStart: (w: Workout) => void;
  onPause: () => void;
  onResume: () => void;
  onSkip: () => void;
  onStop: () => void;
  onIntensity: (x: number) => void;
  onAdd: (w: Workout) => void;
  onRemove: (id: string) => void;
  onClearResult: () => void;
  interrupted?: { name: string; elapsedS: number; totalS: number } | null;
  onResumeInterrupted?: () => void;
  onDropInterrupted?: () => void;
}

const fmtMin = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, '0')}` : `${Math.round(s / 60)} min`);

/** Bibliothèque, import .zwo, éditeur simple et lecteur de séance. */
export function WorkoutCard(p: Props) {
  const [ftpText, setFtpText] = useState(String(p.ftp));
  // FTP changée ailleurs (écran de fin d'un test FTP, Réglages) : le champ suit
  useEffect(() => setFtpText(String(p.ftp)), [p.ftp]);
  const [importMsg, setImportMsg] = useState<{ ok: boolean; msg: string } | null>(null);
  const [building, setBuilding] = useState(false);
  const [armed, setArmed] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const w = parseZwo(await f.text());
      p.onAdd(w);
      setImportMsg({ ok: true, msg: `« ${w.name} » importé (${fmtMin(totalDuration(w))}).` });
    } catch (err) {
      setImportMsg({ ok: false, msg: `Import impossible : ${err instanceof Error ? err.message : String(err)}` });
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const pl = p.player;
  if (pl) {
    const target = pl.targetW;
    const step = pl.step;
    const next = pl.nextStep;
    const pct = target !== null ? (target / p.ftp) * 100 : null;
    return (
      <section className="card workout playing">
        <header>
          <h2>{pl.workout.name}</h2>
          <span className="muted small">{fmtDuration(pl.elapsedS)} / {fmtDuration(pl.total)}</span>
        </header>
        <div className="wo-now">
          <div>
            <div className="muted small">{step?.label ?? 'Fin'}</div>
            <div className="wo-target" style={{ color: pct !== null ? zoneFor(pct).color : 'var(--muted)' }}>
              {target !== null ? <><span className="num">{target}</span><span className="unit">W</span></> : <span className="num small-num">Roue libre</span>}
            </div>
            <div className="muted small">{pct !== null ? `${zoneFor(pct).name} · ${Math.round(pct)} % FTP` : 'Pédalez à votre guise'}</div>
          </div>
          <div className="wo-remaining">
            <div className="muted small">Reste dans le bloc</div>
            <div className="num">{fmtDuration(Math.ceil(pl.stepRemainingS))}</div>
            {next && <div className="muted small">Ensuite : {next.label}{next.from !== null ? ` · ${Math.round(pl.workout.absolute ? next.from : (next.from / 100) * p.ftp * pl.intensity)} W` : ''}</div>}
          </div>
        </div>
        <WorkoutProfile workout={pl.workout} ftp={p.ftp} elapsedS={pl.elapsedS} height={90} />
        {!p.connected && <p className="hint">Trainer déconnecté : la séance attend qu’il revienne.</p>}
        <div className="row wo-controls">
          {pl.state === 'paused' ? <button className="btn primary big" onClick={p.onResume}>Reprendre</button> : <button className="btn big" onClick={p.onPause}>Pause</button>}
          <button className="btn" onClick={p.onSkip}>Passer le bloc</button>
          <span className="wo-intensity">
            <button className="btn small" aria-label="Intensité −5 %" onClick={() => p.onIntensity(pl.intensity - 0.05)}>−</button>
            <span className="num">{Math.round(pl.intensity * 100)} %</span>
            <button className="btn small" aria-label="Intensité +5 %" onClick={() => p.onIntensity(pl.intensity + 0.05)}>+</button>
          </span>
          <button className="link" onClick={() => (armed === 'stop' ? (p.onStop(), setArmed(null)) : setArmed('stop'))} onBlur={() => setArmed(null)}>
            {armed === 'stop' ? (pl.workout.ftpTest ? 'Toucher encore : fin du test' : 'Toucher encore pour arrêter') : pl.workout.ftpTest ? 'Je n’en peux plus (fin du test)' : 'Arrêter la séance'}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="card workout">
      <header>
        <h2>Entraînements</h2>
        <label className="ftp">
          <span className="muted small">FTP</span>
          <input type="number" inputMode="numeric" id="ftp" min={50} max={600} value={ftpText}
            onChange={(e) => setFtpText(e.target.value)}
            onBlur={() => { const v = Number(ftpText); if (v >= 50 && v <= 600) p.onFtp(v); else setFtpText(String(p.ftp)); }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
          <span className="muted small">W</span>
        </label>
      </header>

      {p.interrupted && (
        <div className="hint">
          La séance « {p.interrupted.name} » a été interrompue à {fmtDuration(p.interrupted.elapsedS)} / {fmtDuration(p.interrupted.totalS)}.
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn small primary" disabled={!p.connected} onClick={p.onResumeInterrupted}>Reprendre la séance</button>
            <button className="link" onClick={p.onDropInterrupted}>L’abandonner</button>
          </div>
        </div>
      )}
      {p.result && (
        <div className="summary">
          <div className="summary-head">
            <strong>{p.result.completed ? `« ${p.result.workout.name} » terminée !` : `« ${p.result.workout.name} » arrêtée.`}</strong>
            <button className="link" onClick={p.onClearResult}>Fermer</button>
          </div>
          {p.result.ftpEstimate !== undefined ? (
            <div className="row">
              <span>FTP estimée : <strong className="num">{p.result.ftpEstimate} W</strong> <span className="muted">(actuelle : {p.ftp} W)</span></span>
              <button className="btn small primary" onClick={() => { p.onFtp(p.result!.ftpEstimate!); setFtpText(String(p.result!.ftpEstimate)); p.onClearResult(); }}>Adopter cette FTP</button>
            </div>
          ) : p.result.workout.ftpTest ? (
            <p className="muted small">Test trop court pour estimer la FTP (il faut au moins une minute d’effort).</p>
          ) : (
            <p className="muted small">La sortie est enregistrée dans « Mes sorties », prête pour Strava.</p>
          )}
        </div>
      )}

      <ul className="wo-list">
        {p.library.map((w) => (
          <li key={w.id}>
            <div className="wo-head">
              <strong>{w.name}</strong>
              <span className="muted small">{fmtMin(totalDuration(w))}{w.ftpTest ? '' : ` · charge ${stressScore(w, p.ftp)}`}</span>
            </div>
            {w.description && <div className="muted small">{w.description}</div>}
            <WorkoutProfile workout={w} ftp={p.ftp} />
            <div className="row">
              <button className="btn small primary" disabled={!p.connected} onClick={() => p.onStart(w)} title={p.connected ? '' : 'Connectez le trainer d’abord'}>Lancer</button>
              {!w.builtIn && (
                <button className="link" onClick={() => (armed === w.id ? (p.onRemove(w.id), setArmed(null)) : setArmed(w.id))} onBlur={() => setArmed(null)}>
                  {armed === w.id ? 'Toucher encore pour supprimer' : 'Supprimer'}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      <div className="row wo-tools">
        <button className="btn small" onClick={() => fileRef.current?.click()}>Importer un .zwo</button>
        <input ref={fileRef} type="file" accept=".zwo,application/xml,text/xml" hidden onChange={(e) => onFile(e.target.files?.[0])} aria-label="Fichier .zwo" />
        <button className="btn small ghost" onClick={() => setBuilding((b) => !b)}>{building ? 'Fermer l’éditeur' : 'Créer une séance'}</button>
      </div>
      {importMsg && <div className={importMsg.ok ? 'hint' : 'error'}>{importMsg.msg}</div>}
      {building && <Builder ftp={p.ftp} onSave={(w) => { p.onAdd(w); setBuilding(false); setImportMsg({ ok: true, msg: `« ${w.name} » ajoutée à la bibliothèque.` }); }} />}
    </section>
  );
}

type Draft = { type: Block['type']; min: number; pct: number; pct2: number; repeat: number; onS: number; offS: number };
const newDraft = (): Draft => ({ type: 'steady', min: 10, pct: 75, pct2: 50, repeat: 5, onS: 60, offS: 60 });

function toBlock(d: Draft): Block {
  if (d.type === 'ramp') return { type: 'ramp', durationS: d.min * 60, fromPct: d.pct, toPct: d.pct2 };
  if (d.type === 'intervals') return { type: 'intervals', repeat: d.repeat, onS: d.onS, onPct: d.pct, offS: d.offS, offPct: d.pct2 };
  if (d.type === 'free') return { type: 'free', durationS: d.min * 60 };
  return { type: 'steady', durationS: d.min * 60, pct: d.pct };
}

/** Éditeur simple : une liste de blocs. */
function Builder({ ftp, onSave }: { ftp: number; onSave: (w: Workout) => void }) {
  const [name, setName] = useState('Ma séance');
  const [drafts, setDrafts] = useState<Draft[]>([{ ...newDraft(), type: 'ramp', pct: 45, pct2: 70 }, newDraft()]);
  const set = (i: number, patch: Partial<Draft>) => setDrafts((ds) => ds.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const n = (v: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number(v) || lo));
  const workout: Workout = { id: `perso-${Date.now()}`, name: name.trim() || 'Ma séance', blocks: drafts.map(toBlock) };
  return (
    <div className="builder">
      <label className="small muted" htmlFor="wo-name">Nom</label>
      <input id="wo-name" className="text" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      {drafts.map((d, i) => (
        <div className="block-row" key={i}>
          <select value={d.type} onChange={(e) => set(i, { type: e.target.value as Block['type'] })} aria-label={`Type du bloc ${i + 1}`}>
            <option value="steady">Bloc</option>
            <option value="ramp">Rampe</option>
            <option value="intervals">Intervalles</option>
            <option value="free">Roue libre</option>
          </select>
          {d.type === 'intervals' ? (
            <>
              <input type="number" value={d.repeat} onChange={(e) => set(i, { repeat: n(e.target.value, 1, 50) })} aria-label="Répétitions" /><span>×</span>
              <input type="number" value={d.onS} onChange={(e) => set(i, { onS: n(e.target.value, 5, 3600) })} aria-label="Effort (s)" /><span>s à</span>
              <input type="number" value={d.pct} onChange={(e) => set(i, { pct: n(e.target.value, 20, 300) })} aria-label="Effort (% FTP)" /><span>% /</span>
              <input type="number" value={d.offS} onChange={(e) => set(i, { offS: n(e.target.value, 0, 3600) })} aria-label="Récup (s)" /><span>s à</span>
              <input type="number" value={d.pct2} onChange={(e) => set(i, { pct2: n(e.target.value, 20, 300) })} aria-label="Récup (% FTP)" /><span>%</span>
            </>
          ) : (
            <>
              <input type="number" value={d.min} onChange={(e) => set(i, { min: n(e.target.value, 1, 240) })} aria-label="Durée (min)" /><span>min</span>
              {d.type !== 'free' && <><span>à</span><input type="number" value={d.pct} onChange={(e) => set(i, { pct: n(e.target.value, 20, 300) })} aria-label="Puissance (% FTP)" /><span>%</span></>}
              {d.type === 'ramp' && <><span>→</span><input type="number" value={d.pct2} onChange={(e) => set(i, { pct2: n(e.target.value, 20, 300) })} aria-label="Puissance finale (% FTP)" /><span>%</span></>}
            </>
          )}
          <button className="link" onClick={() => setDrafts((ds) => ds.filter((_, j) => j !== i))} disabled={drafts.length <= 1}>Retirer</button>
        </div>
      ))}
      <WorkoutProfile workout={workout} ftp={ftp} />
      <div className="row">
        <button className="btn small ghost" onClick={() => setDrafts((ds) => [...ds, newDraft()])}>+ Ajouter un bloc</button>
        <button className="btn small primary" onClick={() => onSave(workout)}>Enregistrer ({fmtMin(totalDuration(workout))})</button>
      </div>
    </div>
  );
}
