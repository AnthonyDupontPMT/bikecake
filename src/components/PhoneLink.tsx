import { useEffect, useMemo, useState } from 'react';
import { newCode, type LinkKey } from '../sensor/link';
import type { PhoneTrainer } from '../sensor/phoneTrainer';

interface Props {
  /** Jeton du compte connecté (lien automatique avec un téléphone connecté au même compte). */
  token?: string;
  accountName?: string;
  /** Démarre le « trainer » téléphone sur cet écran. */
  onStart: (key: LinkKey) => PhoneTrainer;
  onClose: () => void;
}

/** Sur l'écran de la sortie : relier un téléphone qui sert de capteur de cadence (pas de trainer ni de clicker). */
export function PhoneLink(p: Props) {
  const code = useMemo(() => newCode(), []);
  const [useCode, setUseCode] = useState(!p.token);
  const [trainer, setTrainer] = useState<PhoneTrainer | null>(null);
  const [sensorOn, setSensorOn] = useState(false);
  const [rpm, setRpm] = useState(0);
  const url = `${location.origin}/?capteur${useCode ? `=${code}` : ''}`;

  const start = () => {
    const t = p.onStart(useCode ? { code } : { token: p.token! });
    t.onSensor = setSensorOn;
    setTrainer(t);
  };
  useEffect(() => {
    if (!trainer) return;
    return trainer.on('metrics', (m) => setRpm(m.cadenceRpm ?? 0));
  }, [trainer]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && p.onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [p.onClose]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="modal-back" onClick={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className="modal phone-link" role="dialog" aria-modal="true" aria-label="Téléphone comme capteur">
        <h2>Pas de trainer ? Ton téléphone sert de capteur</h2>
        <p className="muted small">
          Glisse un téléphone dans une poche <b>ajustée</b> sur la cuisse (cuissard, legging) ou attache-le avec une bande élastique.
          À chaque tour de pédale, il mesure ta cadence ; cet écran affiche la sortie. La puissance est <b>estimée</b> d’après la cadence,
          la pente et tes vitesses : c’est pour le jeu, pas une vraie mesure.
        </p>
        {!trainer ? (
          <>
            {p.token && (
              <div className="pl-tabs" role="radiogroup" aria-label="Comment relier le téléphone">
                <button role="radio" aria-checked={!useCode} className={!useCode ? 'on' : ''} onClick={() => setUseCode(false)}>Même compte</button>
                <button role="radio" aria-checked={useCode} className={useCode ? 'on' : ''} onClick={() => setUseCode(true)}>Avec un code</button>
              </div>
            )}
            <ol className="help">
              {useCode ? (
                <>
                  <li>Sur le téléphone, ouvre <b className="mono">{url.replace(/^https?:\/\//, '')}</b></li>
                  <li>Ou ouvre BikeCake → Profil → « Ce téléphone sert de capteur » et tape le code <b className="link-code" aria-label={`Code ${code.split('').join(' ')}`}>{code}</b></li>
                </>
              ) : (
                <li>Sur le téléphone, connecté au compte <b>{p.accountName}</b> : Profil → « Ce téléphone sert de capteur ».</li>
              )}
              <li>Touche « Démarrer le capteur » sur le téléphone, mets-le dans ta poche et pédale.</li>
            </ol>
            <div className="row">
              <button className="btn primary" onClick={start}>Attendre le téléphone</button>
              <button className="btn ghost" onClick={p.onClose}>Fermer</button>
            </div>
          </>
        ) : (
          <>
            <p className={`phone-status ${sensorOn ? 'ok' : ''}`} role="status">
              {sensorOn ? <>✓ Téléphone relié · <b className="num">{rpm}</b> tr/min</> : <>En attente du téléphone{useCode ? <> (code <b className="link-code">{code}</b>)</> : null}…</>}
            </p>
            <div className="row">
              <button className="btn primary" onClick={p.onClose}>{sensorOn ? 'C’est parti' : 'Fermer'}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
