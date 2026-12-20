// Ce que le compte garde d'un appareil à l'autre, et comment on fusionne deux progressions.
// Gardé : profil (nom, couleur, identifiant en ligne), garage, progression (quêtes, travail), FTP, poids,
// records de segments, courses, séances créées. Pas gardé : les sorties détaillées et les routes GPX (trop
// lourdes : elles restent sur l'appareil et dans la sauvegarde), les jetons Strava (secrets), les réglages de
// l'appareil (qualité 3D, vue, dernier trainer).

export const SYNCED_KEYS = [
  'bikecake.profile.v1',
  'bikecake.look.v1',
  'bikecake.game.v1',
  'bikecake.ftp.v1',
  'bikecake.weight.v1',
  'bikecake.pbs.v1',
  'bikecake.races.v1',
  'bikecake.workouts.v1',
] as const;

export type SyncData = Record<string, string>;

export function collect(storage: Pick<Storage, 'getItem'> = localStorage): SyncData {
  const out: SyncData = {};
  for (const k of SYNCED_KEYS) {
    const v = storage.getItem(k);
    if (v !== null) out[k] = v;
  }
  return out;
}

export function apply(data: SyncData, storage: Pick<Storage, 'setItem'> = localStorage): void {
  for (const k of SYNCED_KEYS) if (typeof data[k] === 'string') storage.setItem(k, data[k]);
}

const parse = <T,>(s: string | undefined): T | null => {
  if (s === undefined) return null;
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
};

interface Game { unlocked: Record<string, number>; workKj: number; rideS: number }
type Pbs = Record<string, { timeS: number } & Record<string, unknown>>;
type WithId = { id: string } & Record<string, unknown>;

/**
 * Fusionne la progression du compte et celle de cet appareil : on ne perd rien.
 * Quêtes : toutes, à la première date ; travail et temps : le plus grand ; records : le meilleur temps ;
 * courses et séances : toutes (par identifiant). Profil, garage, FTP, poids : ceux du compte s'il en a.
 */
export function merge(account: SyncData | null, local: SyncData): SyncData {
  if (!account) return { ...local };
  const out: SyncData = { ...local, ...account };
  const ga = parse<Game>(account['bikecake.game.v1']);
  const gl = parse<Game>(local['bikecake.game.v1']);
  if (ga && gl) {
    const unlocked: Record<string, number> = { ...gl.unlocked };
    for (const [id, at] of Object.entries(ga.unlocked ?? {})) unlocked[id] = unlocked[id] ? Math.min(unlocked[id], at) : at;
    out['bikecake.game.v1'] = JSON.stringify({ unlocked, workKj: Math.max(ga.workKj || 0, gl.workKj || 0), rideS: Math.max(ga.rideS || 0, gl.rideS || 0) });
  }
  const pa = parse<Pbs>(account['bikecake.pbs.v1']);
  const pl = parse<Pbs>(local['bikecake.pbs.v1']);
  if (pa && pl) {
    const pbs: Pbs = { ...pl };
    for (const [k, v] of Object.entries(pa)) if (!pbs[k] || v.timeS < pbs[k].timeS) pbs[k] = v;
    out['bikecake.pbs.v1'] = JSON.stringify(pbs);
  }
  for (const k of ['bikecake.races.v1', 'bikecake.workouts.v1']) {
    const a = parse<WithId[]>(account[k]);
    const l = parse<WithId[]>(local[k]);
    if (Array.isArray(a) && Array.isArray(l)) {
      const seen = new Set(a.map((x) => x.id));
      const all = [...a, ...l.filter((x) => !seen.has(x.id))];
      // Courses : les 30 plus récentes, comme sur l'appareil
      out[k] = JSON.stringify(k === 'bikecake.races.v1' ? all.sort((x, y) => Number(y.startAt) - Number(x.startAt)).slice(0, 30) : all);
    }
  }
  return out;
}

/** Les deux jeux de données disent-ils la même chose ? (pour ne pas réécrire ni recharger pour rien) */
export const sameData = (a: SyncData, b: SyncData) => SYNCED_KEYS.every((k) => a[k] === b[k]);
