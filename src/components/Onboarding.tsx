import { useState } from 'react';
import { Logo } from './Logo';

interface Props {
  nameLocked?: boolean;
  name: string;
  weightKg: number;
  ftp: number;
  hasBluetooth: boolean;
  isIOS: boolean;
  onProfile: (name: string, weightKg: number, ftp: number) => void;
  onConnect: () => void;
  onDemo: () => void;
  onVitrine: () => void;
  onDone: () => void;
}

const DEFAULT_FTP = 200;

/** Accueil en quatre étapes, au premier lancement (et depuis les Réglages). */
export function Onboarding(p: Props) {
  const [step, setStep] = useState(p.nameLocked ? 1 : 0);
  const [name, setName] = useState(p.name === 'Cycliste' ? '' : p.name);
  const [weight, setWeight] = useState(String(p.weightKg));
  const [ftp, setFtp] = useState(String(p.ftp));
  const [unknownFtp, setUnknownFtp] = useState(false);

  const saveProfile = (skip = false) => {
    const w = Number(weight);
    const f = Number(ftp);
    const n = p.nameLocked ? p.name : name.trim() || 'Cycliste';
    if (skip) p.onProfile(n, p.weightKg, p.ftp);
    else p.onProfile(n, w >= 30 && w <= 200 ? w : p.weightKg, unknownFtp ? DEFAULT_FTP : f >= 50 && f <= 600 ? f : p.ftp);
    setStep(2);
  };

  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="Bienvenue dans BikeCake">
      <div className="modal onboarding">
        <div className="steps" aria-hidden="true">{[0, 1, 2, 3].map((i) => <span key={i} className={i <= step ? 'on' : ''} />)}</div>
        {step === 0 && (
          <>
            <div className="ob-hero"><Logo size={72} /><h2>Bienvenue dans BikeCake</h2></div>
            <p>BikeCake transforme ton home trainer en jeu : des parcours en 3D, des séances, des courses contre des cyclistes virtuels ou entre amis. Chaque sortie fait gagner de l’XP et des parts de gâteau.</p>
            <p className="muted small">Tout se règle en 1 minute. Rien à installer.</p>
            {!p.hasBluetooth && (
              <p className="hint">
                {p.isIOS ? <>Sur iPad/iPhone, ouvre cette page dans l’app <b>Bluefy</b> pour te connecter au trainer. </> : <>Ce navigateur n’a pas le Bluetooth : utilise Chrome ou Edge. </>}
                Le mode démo marche partout.
              </p>
            )}
            <div className="row">
              <button className="btn primary big" onClick={() => setStep(1)}>Commencer</button>
              <button className="btn big ghost" onClick={p.onVitrine}>Voir la démo</button>
            </div>
            <p className="muted small">« Voir la démo » : BikeCake en vitrine, sans trainer ni réglage — idéal pour le montrer.</p>
          </>
        )}
        {step === 1 && (
          <>
            <h2>{p.nameLocked ? `Ton profil, ${p.name}` : 'Ton profil'}</h2>
            <p className="muted small">Deux chiffres pour un jeu plus juste. Tu peux passer : tout se change plus tard dans les Réglages.</p>
            <div className="form-grid">
              {!p.nameLocked && (
                <>
                  <label htmlFor="ob-name">Ton nom</label>
                  <input id="ob-name" className="text" value={name} maxLength={20} placeholder="Cycliste" onChange={(e) => setName(e.target.value)} />
                </>
              )}
              <label htmlFor="ob-weight">Poids (kg)</label>
              <input id="ob-weight" className="text" type="number" inputMode="numeric" value={weight} onChange={(e) => setWeight(e.target.value)} />
              <label htmlFor="ob-ftp">FTP (W)</label>
              <input id="ob-ftp" className="text" type="number" inputMode="numeric" value={unknownFtp ? String(DEFAULT_FTP) : ftp} disabled={unknownFtp} onChange={(e) => setFtp(e.target.value)} />
            </div>
            <div className="ob-explain">
              <p><b>Poids</b> : en montée, plus on est léger, plus on va vite. Il sert à calculer ta vitesse dans le jeu.</p>
              <p><b>FTP</b> (« seuil de puissance ») : la puissance, en watts, que tu peux tenir environ <b>une heure</b>. Les séances s’en servent pour doser l’effort : « 5 min à 90 % » veut dire 90 % de ta FTP. Repère : 150 à 250 W pour la plupart des cyclistes.</p>
            </div>
            <label className="check"><input type="checkbox" checked={unknownFtp} onChange={(e) => setUnknownFtp(e.target.checked)} /> Je ne connais pas ma FTP : commencer avec {DEFAULT_FTP} W (le « Test FTP » de 20 min la mesurera)</label>
            <div className="row">
              <button className="btn ghost" onClick={() => setStep(0)}>Retour</button>
              <button className="btn primary" onClick={() => saveProfile()}>Continuer</button>
              <button className="link" onClick={() => saveProfile(true)}>Passer cette étape</button>
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <h2>Ton home trainer</h2>
            <ol className="help">
              <li>Branche le trainer et pédale quelques tours pour le réveiller.</li>
              <li>Ferme Zwift ou l’app du fabricant : un trainer n’accepte souvent qu’une connexion.</li>
              <li>Touche « Connecter » et choisis-le dans la liste.</li>
            </ol>
            <div className="row">
              <button className="btn primary" disabled={!p.hasBluetooth} onClick={() => { p.onConnect(); setStep(3); }}>Connecter le trainer</button>
              <button className="btn ghost" onClick={() => { p.onDemo(); setStep(3); }}>Essayer en mode démo</button>
              <button className="link" onClick={() => setStep(3)}>Plus tard</button>
            </div>
          </>
        )}
        {step === 3 && (
          <>
            <h2>C’est parti !</h2>
            <ul className="help">
              <li><b>Parcours</b> : choisis une route (ou importe ta montée en GPX), puis « Démarrer la sortie ». La 3D suit la pente.</li>
              <li><b>Entraînements</b> : « Endurance » pour commencer, ou « Test FTP » pour mesurer ta FTP.</li>
              <li><b>Courses</b> : « Contre des cyclistes virtuels », ou entre amis avec une sortie de groupe.</li>
              <li><b>Vitesses</b> : boutons − / + (ou touches + / -, ou Zwift Click via BikeControl).</li>
            </ul>
            <p className="muted small">Installe BikeCake comme une app : menu du navigateur → « Installer » ou « Sur l’écran d’accueil » (sur iPad, reste dans Bluefy pour le Bluetooth).</p>
            <button className="btn primary big" onClick={p.onDone}>À vos pédales</button>
          </>
        )}
      </div>
    </div>
  );
}
