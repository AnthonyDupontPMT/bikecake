import { useEffect, useRef, useState } from 'react';
import { CadenceDetector } from '../sensor/cadence';
import { normCode, SensorLinkClient, type LinkKey, type LinkStatus } from '../sensor/link';
import { Logo } from './Logo';

interface Props {
  /** Jeton du compte connecté sur ce téléphone, s'il y en a un. */
  token?: string;
  accountName?: string;
  /** Code reçu dans l'adresse (?capteur=ABC234). */
  initialCode?: string;
  onExit: () => void;
}

type MotionPerm = { requestPermission?: () => Promise<'granted' | 'denied'> };

/** Le téléphone devient un capteur de cadence : à mettre dans une poche ajustée sur la cuisse. */
export function PhoneSensor(p: Props) {
  const [code, setCode] = useState(normCode(p.initialCode ?? ''));
  const [viaAccount, setViaAccount] = useState(!!p.token && !p.initialCode);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<LinkStatus>('closed');
  const [rpm, setRpm] = useState(0);
  const [quality, setQuality] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const stopRef = useRef<() => void>(() => undefined);

  useEffect(() => () => stopRef.current(), []);

  const start = async () => {
    setError(null);
    const key: LinkKey | null = viaAccount && p.token ? { token: p.token } : code.length === 6 ? { code } : null;
    if (!key) return setError('Tape le code à 6 caractères affiché sur l’écran de la sortie.');
    if (typeof DeviceMotionEvent === 'undefined') return setError('Ce navigateur ne donne pas accès à l’accéléromètre.');
    const perm = (DeviceMotionEvent as unknown as MotionPerm).requestPermission;
    if (perm) {
      try {
        if ((await perm()) !== 'granted') return setError('Accès aux mouvements refusé. Sur iPhone : Réglages → Safari → Mouvement et orientation, puis réessaie.');
      } catch {
        return setError('Accès aux mouvements refusé.');
      }
    }
    const det = new CadenceDetector();
    let got = 0;
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (!a) return;
      got++;
      det.push(performance.now(), a.x ?? NaN, a.y ?? NaN, a.z ?? NaN);
    };
    window.addEventListener('devicemotion', onMotion);
    const link = new SensorLinkClient(key, 'sensor');
    link.onStatus = setStatus;
    link.start();
    // l'écran reste allumé : écran éteint, le téléphone arrête de mesurer
    let lock: { release: () => Promise<void> } | null = null;
    const wake = async () => {
      try {
        lock = await (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null;
      } catch {
        /* pas de verrou d'écran : il faudra garder l'écran allumé à la main */
      }
    };
    void wake();
    const vis = () => document.visibilityState === 'visible' && void wake();
    document.addEventListener('visibilitychange', vis);
    const timer = setInterval(() => {
      const r = det.read(performance.now());
      setRpm(r.rpm);
      setQuality(r.quality);
      link.send({ t: 'c', rpm: r.rpm, q: r.quality });
      if (got === 0) setError('Aucune mesure de mouvement : ce téléphone ou ce navigateur ne transmet pas l’accéléromètre.');
    }, 1000);
    stopRef.current = () => {
      clearInterval(timer);
      window.removeEventListener('devicemotion', onMotion);
      document.removeEventListener('visibilitychange', vis);
      link.stop();
      void lock?.release().catch(() => undefined);
      setRunning(false);
    };
    setRunning(true);
  };

  return (
    <main className="phone-sensor" aria-label="Téléphone capteur">
      <header className="ps-head"><Logo size={36} /><b>BikeCake · capteur</b></header>
      {!running ? (
        <section className="ps-card">
          <h1>Ce téléphone sert de capteur</h1>
          <p>Il mesure ta cadence pendant qu’un autre écran (iPad, ordi, télé) affiche la sortie.</p>
          {p.token && (
            <label className="check">
              <input type="checkbox" checked={viaAccount} onChange={(e) => setViaAccount(e.target.checked)} /> Relier par mon compte{p.accountName ? ` (${p.accountName})` : ''}
            </label>
          )}
          {!viaAccount && (
            <>
              <label htmlFor="ps-code">Code affiché sur l’écran de la sortie</label>
              <input id="ps-code" className="text link-input" value={code} maxLength={7} autoCapitalize="characters" autoComplete="off" inputMode="text"
                onChange={(e) => setCode(normCode(e.target.value))} placeholder="ABC234" />
            </>
          )}
          <ol className="help">
            <li>Sur l’écran de la sortie : Équipement → « Téléphone comme capteur ».</li>
            <li>Touche « Démarrer », puis glisse le téléphone dans une poche <b>ajustée</b> sur la cuisse (ou attache-le avec une bande).</li>
            <li>Laisse l’écran allumé ; pédale !</li>
          </ol>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary big" onClick={() => void start()}>Démarrer le capteur</button>
          <button className="link" onClick={p.onExit}>Revenir à BikeCake</button>
        </section>
      ) : (
        <section className="ps-live" aria-live="polite">
          <div className="ps-rpm"><b className="num">{rpm}</b><span>tr/min</span></div>
          <p className={`ps-state ${status === 'open' ? 'ok' : ''}`}>
            {status === 'open' ? '✓ Relié à l’écran de la sortie' : 'Connexion à l’écran…'}
          </p>
          <p className="muted small">{rpm === 0 ? 'Pédale : la cadence apparaît après quelques tours.' : quality < 0.5 ? 'Mouvement irrégulier : serre le téléphone contre la cuisse.' : 'Bonne mesure.'}</p>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn big" onClick={() => stopRef.current()}>Arrêter</button>
        </section>
      )}
    </main>
  );
}
