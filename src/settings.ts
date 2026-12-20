// Réglages simples et sauvegarde de toutes les données BikeCake (localStorage).

export type Quality = 'auto' | 'photo' | 'high' | 'low';

const QUALITY = 'bikecake.quality.v1';
const ONBOARDED = 'bikecake.onboarded.v1';
const PREFIX = 'bikecake.';
const ACCOUNT = 'bikecake.account.v1';

const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const set = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* indisponible */
  }
};

export const loadQuality = (): Quality => {
  const q = get(QUALITY);
  return q === 'photo' || q === 'high' || q === 'low' ? q : 'auto';
};
export const saveQuality = (q: Quality) => set(QUALITY, q);

export const isOnboarded = () => get(ONBOARDED) === '1';
export const setOnboarded = (v: boolean) => set(ONBOARDED, v ? '1' : null);

export interface Backup {
  app: 'BikeCake';
  version: 1;
  savedAt: string;
  data: Record<string, string>;
}

/** Toutes les données BikeCake du navigateur, dans un seul fichier. */
export function exportBackup(storage: Storage = localStorage): Backup {
  const data: Record<string, string> = {};
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    // La session du compte reste sur l'appareil (on se reconnecte avec un code, pas avec un fichier)
    if (k?.startsWith(PREFIX) && k !== ACCOUNT) data[k] = storage.getItem(k) ?? '';
  }
  return { app: 'BikeCake', version: 1, savedAt: new Date().toISOString(), data };
}

/** Restaure une sauvegarde : remplace les données BikeCake (rien d'autre). Renvoie le nombre de clés. */
export function importBackup(text: string, storage: Storage = localStorage): number {
  let b: Backup;
  try {
    b = JSON.parse(text);
  } catch {
    throw new Error('ce fichier n’est pas une sauvegarde BikeCake');
  }
  if (b?.app !== 'BikeCake' || typeof b.data !== 'object' || !b.data) throw new Error('ce fichier n’est pas une sauvegarde BikeCake');
  const keys = Object.keys(b.data).filter((k) => k.startsWith(PREFIX));
  // Les valeurs sont du texte (JSON ou non, ex. la qualité « low ») ; tout autre type est refusé.
  if (keys.some((k) => typeof b.data[k] !== 'string')) throw new Error('sauvegarde abîmée');
  clearAll(storage);
  for (const k of keys) storage.setItem(k, b.data[k]);
  return keys.length;
}

export function clearAll(storage: Storage = localStorage): void {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k?.startsWith(PREFIX)) keys.push(k);
  }
  keys.forEach((k) => storage.removeItem(k));
}
