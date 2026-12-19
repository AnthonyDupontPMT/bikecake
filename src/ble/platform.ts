/** iPhone / iPad (Bluefy), y compris l'iPad qui se présente comme un Mac. */
export function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && (navigator.maxTouchPoints ?? 0) > 1);
}

/** Lancée depuis l'écran d'accueil iOS : moteur Safari, donc pas de Bluetooth. */
export function isIOSHomeScreenApp(): boolean {
  return isIOS() && (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
