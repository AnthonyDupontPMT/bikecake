// Apparence du cycliste (Garage) : cadre, casque, teint. Le maillot est la couleur du profil en ligne.

export interface Look {
  frame: string;
  helmet: string;
  skin: string;
}

export const FRAME_COLORS = ['#4fd1a5', '#ff5d8f', '#2f6fdf', '#1d2027', '#f4f1ea', '#e8344e', '#f0c987', '#7a5cff'];
export const HELMET_COLORS = ['#f4f1ea', '#1d2027', '#ff5d8f', '#4fd1a5', '#ffb347', '#6cb8ff'];
/** Teints de peau, du plus clair au plus foncé. */
export const SKIN_TONES = ['#f1cfb0', '#e0b28f', '#c98d68', '#a86f4c', '#7d4f33', '#553424'];

export const DEFAULT_LOOK: Look = { frame: FRAME_COLORS[0], helmet: HELMET_COLORS[0], skin: SKIN_TONES[2] };

const KEY = 'bikecake.look.v1';

export function loadLook(): Look {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Look> | null;
    const ok = (v: unknown, list: string[], d: string) => (typeof v === 'string' && list.includes(v) ? v : d);
    return {
      frame: ok(raw?.frame, FRAME_COLORS, DEFAULT_LOOK.frame),
      helmet: ok(raw?.helmet, HELMET_COLORS, DEFAULT_LOOK.helmet),
      skin: ok(raw?.skin, SKIN_TONES, DEFAULT_LOOK.skin),
    };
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
