// Chargement des modules 3D (import dynamique) avec nouvelles tentatives.
// Sur iPhone/iPad, « Importing a module script failed. » arrive après un déploiement (la page ouverte
// demande un fichier de l'ancienne version) ou sur un réseau capricieux. On réessaie deux fois, puis,
// si aucune sortie n'est en cours, on recharge la page une fois (elle prend alors la dernière version).

const RELOAD_KEY = 'bikecake.reloadForModule';
const RELOAD_GAP_MS = 60_000;

let busy: () => boolean = () => false;
/** L'app indique ici quand un rechargement ferait perdre quelque chose (trainer branché, sortie en cours). */
export function setReloadBlocker(f: () => boolean) {
  busy = f;
}

const SCREEN_KEY = 'bikecake.screenBeforeReload';
const SCREENS = ['home', 'solo', 'ride', 'routes', 'workouts', 'race', 'online', 'garage', 'me'];

/** L'écran affiché, gardé pour la session (sert seulement après un rechargement automatique). */
export function rememberScreen(screen: string) {
  try {
    sessionStorage.setItem(SCREEN_KEY, screen);
  } catch {
    /* sans sessionStorage : on rouvrira l'accueil */
  }
}

/** Juste après un rechargement automatique : l'écran où l'on était ; sinon null (ouverture normale). */
export function resumeScreen(): string | null {
  try {
    const s = sessionStorage.getItem(SCREEN_KEY);
    return Date.now() - lastReload() < RELOAD_GAP_MS && s && SCREENS.includes(s) ? s : null;
  } catch {
    return null;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function lastReload(): number {
  try {
    return Number(sessionStorage.getItem(RELOAD_KEY)) || 0;
  } catch {
    return 0;
  }
}

/** Recharge la page si c'est sans risque et pas déjà fait dans la dernière minute. */
export function reloadForModule(): boolean {
  if (busy() || Date.now() - lastReload() < RELOAD_GAP_MS) return false;
  try {
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false; // sans sessionStorage, pas de garde-fou contre une boucle : on ne recharge pas
  }
  location.reload();
  return true;
}

export async function importWithRetry<T>(load: () => Promise<T>, opts: { tries?: number; autoReload?: boolean } = {}): Promise<T> {
  const tries = opts.tries ?? 3;
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await load();
    } catch (err) {
      last = err;
      if (i < tries - 1) await sleep(700 * (i + 1));
    }
  }
  if (opts.autoReload !== false && reloadForModule()) return new Promise<T>(() => undefined);
  throw last;
}
