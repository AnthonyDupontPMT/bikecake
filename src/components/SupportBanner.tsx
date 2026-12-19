import { isIOS as detectIOS, isIOSHomeScreenApp } from '../ble/platform';

const isIOS = detectIOS();

/** Prévient quand le navigateur ne peut pas parler Bluetooth. */
export function SupportBanner() {
  const hasBluetooth = 'bluetooth' in navigator;
  if (hasBluetooth && window.isSecureContext) return null;
  return (
    <div className="banner" role="alert">
      {!window.isSecureContext ? (
        <p>
          <strong>Connexion non sécurisée.</strong> Web Bluetooth ne fonctionne qu’en HTTPS ou sur
          <code> localhost</code>. Sur l’iPad, lancez <code>npm run dev:lan</code> et ouvrez l’adresse
          <code> https://</code> affichée.
        </p>
      ) : isIOSHomeScreenApp() ? (
        <p>
          <strong>Ouverte depuis l’écran d’accueil, l’app tourne dans Safari, sans Bluetooth.</strong> Ouvrez
          plutôt l’adresse directement dans <strong>Bluefy</strong>.
        </p>
      ) : isIOS ? (
        <p>
          <strong>Safari et Chrome sur iPad n’ont pas Web Bluetooth.</strong> Ouvrez cette page dans
          l’app <strong>Bluefy</strong> (gratuite sur l’App Store) pour vous connecter au trainer. Le mode
          démo marche partout.
        </p>
      ) : (
        <p>
          <strong>Ce navigateur n’a pas Web Bluetooth.</strong> Utilisez Chrome ou Edge sur ordinateur ou
          Android, ou Bluefy sur iPad. Le mode démo marche partout.
        </p>
      )}
    </div>
  );
}
