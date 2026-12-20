// Apparence du cycliste (Garage) : modèles (vélo, roues, casque, lunettes) et couleurs (cadre, casque, teint,
// cuissard, chaussettes). Le maillot est la couleur du profil en ligne.

export type BikeModel = 'route' | 'aero' | 'gravel' | 'retro';
export type WheelModel = 'classic' | 'deep' | 'disc';
export type HelmetModel = 'route' | 'aero';

export interface Look {
  frame: string;
  helmet: string;
  skin: string;
  bike: BikeModel;
  wheels: WheelModel;
  helmetModel: HelmetModel;
  glasses: boolean;
  shorts: string;
  socks: string;
}

/** Ce qui change la forme du cycliste et du vélo (il faut le reconstruire) ; le reste n'est que couleurs. */
export type LookModel = Pick<Look, 'bike' | 'wheels' | 'helmetModel' | 'glasses'>;
export const modelKey = (l: LookModel) => `${l.bike}/${l.wheels}/${l.helmetModel}/${l.glasses ? 1 : 0}`;

export const BIKES: { id: BikeModel; name: string; desc: string }[] = [
  { id: 'route', name: 'Route', desc: 'Léger et polyvalent.' },
  { id: 'aero', name: 'Aéro', desc: 'Tubes larges et profilés, pour le plat.' },
  { id: 'gravel', name: 'Gravel', desc: 'Pneus larges, pour les chemins.' },
  { id: 'retro', name: 'Rétro', desc: 'Acier fin et jantes chromées.' },
];
export const WHEELS: { id: WheelModel; name: string; desc: string }[] = [
  { id: 'classic', name: 'Classiques', desc: 'Jantes basses, rayons fins.' },
  { id: 'deep', name: 'Profilées', desc: 'Jantes hautes en carbone.' },
  { id: 'disc', name: 'Lenticulaire', desc: 'Roue arrière pleine, jante haute à l’avant.' },
];
export const HELMETS: { id: HelmetModel; name: string }[] = [
  { id: 'route', name: 'Route' },
  { id: 'aero', name: 'Aéro' },
];

export const FRAME_COLORS = ['#4fd1a5', '#ff5d8f', '#2f6fdf', '#1d2027', '#f4f1ea', '#e8344e', '#f0c987', '#7a5cff'];
export const HELMET_COLORS = ['#f4f1ea', '#1d2027', '#ff5d8f', '#4fd1a5', '#ffb347', '#6cb8ff'];
/** Teints de peau, du plus clair au plus foncé. */
export const SKIN_TONES = ['#f1cfb0', '#e0b28f', '#c98d68', '#a86f4c', '#7d4f33', '#553424'];
export const SHORTS_COLORS = ['#1b1d24', '#1f2a44', '#7a1f3d', '#3d4a3a'];
export const SOCKS_COLORS = ['#f4f1ea', '#1d2027', '#ff5d8f', '#4fd1a5', '#ffb347'];

export const DEFAULT_LOOK: Look = {
  frame: FRAME_COLORS[0], helmet: HELMET_COLORS[0], skin: SKIN_TONES[2],
  bike: 'route', wheels: 'deep', helmetModel: 'route', glasses: true, shorts: SHORTS_COLORS[0], socks: SOCKS_COLORS[0],
};

const KEY = 'bikecake.look.v1';

/** Lit une apparence (stockage, compte) en gardant seulement des valeurs connues. */
export function cleanLook(raw: Partial<Look> | null | undefined): Look {
  const ok = <T extends string>(v: unknown, list: readonly T[], d: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : d);
  return {
    frame: ok(raw?.frame, FRAME_COLORS, DEFAULT_LOOK.frame),
    helmet: ok(raw?.helmet, HELMET_COLORS, DEFAULT_LOOK.helmet),
    skin: ok(raw?.skin, SKIN_TONES, DEFAULT_LOOK.skin),
    bike: ok(raw?.bike, BIKES.map((b) => b.id), DEFAULT_LOOK.bike),
    wheels: ok(raw?.wheels, WHEELS.map((w) => w.id), DEFAULT_LOOK.wheels),
    helmetModel: ok(raw?.helmetModel, HELMETS.map((h) => h.id), DEFAULT_LOOK.helmetModel),
    glasses: typeof raw?.glasses === 'boolean' ? raw.glasses : DEFAULT_LOOK.glasses,
    shorts: ok(raw?.shorts, SHORTS_COLORS, DEFAULT_LOOK.shorts),
    socks: ok(raw?.socks, SOCKS_COLORS, DEFAULT_LOOK.socks),
  };
}

export function loadLook(): Look {
  try {
    return cleanLook(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return DEFAULT_LOOK;
  }
}

export function saveLook(l: Look) {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    /* indisponible */
  }
}
