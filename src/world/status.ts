// État de la 3D, pour les Réglages et le Diagnostic (« la 3D marche-t-elle sur cet appareil ? »).

export interface GlProbe {
  webgl2: boolean;
  webgl1: boolean;
  renderer?: string;
}

/** Teste ce que le navigateur offre, sans rien afficher. */
export function probeWebGL(): GlProbe {
  const out: GlProbe = { webgl2: false, webgl1: false };
  try {
    const c = document.createElement('canvas');
    const gl2 = c.getContext('webgl2') as WebGL2RenderingContext | null;
    out.webgl2 = !!gl2;
    const gl = gl2 ?? (c.getContext('webgl') as WebGLRenderingContext | null);
    out.webgl1 = !!gl;
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      out.renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    /* rien */
  }
  return out;
}

export type World3DState =
  | { state: 'inactive' }
  | { state: 'loading'; step: string }
  | { state: 'ok'; quality: 'photo' | 'high' | 'low'; fps: number }
  | { state: 'error'; message: string };

let current: World3DState = { state: 'inactive' };
const listeners = new Set<(s: World3DState) => void>();

export function setWorld3DState(s: World3DState): void {
  current = s;
  listeners.forEach((l) => l(s));
}
export const getWorld3DState = () => current;
export function onWorld3DState(cb: (s: World3DState) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function describeWorld3D(s: World3DState, probe: GlProbe): string {
  const gl = probe.webgl2 ? 'WebGL 2 disponible' : probe.webgl1 ? 'WebGL 2 absent (WebGL 1 seulement)' : 'WebGL absent';
  const st =
    s.state === 'inactive' ? 'pas encore affichée (mode Parcours)'
      : s.state === 'loading' ? `en construction (${s.step || '…'})`
        : s.state === 'ok' ? `affichée, qualité ${s.quality === 'low' ? 'légère' : s.quality === 'photo' ? 'photo' : 'belle'}, ${s.fps} i/s`
          : `erreur : ${s.message}`;
  return `${gl} · 3D ${st}${probe.renderer ? ` · ${probe.renderer}` : ''}`;
}

/** Message clair quand la 3D ne peut pas démarrer. */
export function explainWorldError(err: unknown, probe: GlProbe): string {
  if (!probe.webgl2) {
    return probe.webgl1
      ? 'La 3D demande WebGL 2, absent de ce navigateur (sur iPhone/iPad : iOS 15 ou plus récent). Le reste de l’app fonctionne.'
      : 'Ce navigateur n’a pas WebGL : la 3D ne peut pas s’afficher. Le reste de l’app fonctionne.';
  }
  const m = err instanceof Error ? err.message : String(err);
  if (/fetch|import|module|Failed to load|Load failed/i.test(m)) return `Le module 3D n’a pas pu se charger (${m}). Touchez « Réessayer » ; si ça persiste, rechargez la page.`;
  return `La 3D n’a pas pu démarrer (${m}). Essayez Réglages → qualité « Légère ».`;
}
