// Cadence à partir de l'accéléromètre d'un téléphone posé sur la cuisse (poche ajustée ou bande élastique).
//
// À chaque tour de pédale, la cuisse monte puis redescend : la gravité, vue du téléphone, oscille une fois
// par tour. On garde les 6 dernières secondes, rééchantillonnées à 25 Hz, et on cherche la période qui se
// répète le mieux (autocorrélation du vecteur accélération, de 0,4 s à 2 s, soit 150 à 30 tr/min).

export const RATE_HZ = 25;
const WINDOW_S = 6;
const MIN_LAG_S = 0.4;
const MAX_LAG_S = 2;
/** En dessous, le téléphone est quasi immobile : pas de pédalage. */
const MIN_STD = 0.35; // m/s²
/** En dessous, le mouvement n'est pas assez régulier pour être un pédalage. */
const MIN_QUALITY = 0.35;

export interface CadenceReading {
  rpm: number;
  /** Régularité du mouvement (0 → 1). */
  quality: number;
}

export class CadenceDetector {
  private samples: { t: number; v: [number, number, number] }[] = [];

  /** t en ms ; accélération (gravité comprise) en m/s². */
  push(t: number, x: number, y: number, z: number): void {
    if (![x, y, z].every(Number.isFinite)) return;
    this.samples.push({ t, v: [x, y, z] });
    const cut = t - WINDOW_S * 1000 - 500;
    while (this.samples.length && this.samples[0].t < cut) this.samples.shift();
  }

  /** Signal rééchantillonné (interpolation linéaire), sans sa moyenne. */
  private resampled(now: number): [number, number, number][] | null {
    const s = this.samples;
    if (s.length < 10 || now - s[0].t < (MAX_LAG_S * 2 + 0.5) * 1000) return null;
    const start = Math.max(s[0].t, now - WINDOW_S * 1000);
    const n = Math.floor(((now - start) / 1000) * RATE_HZ);
    const out: [number, number, number][] = [];
    let j = 0;
    for (let i = 0; i < n; i++) {
      const t = start + (i * 1000) / RATE_HZ;
      while (j < s.length - 2 && s[j + 1].t < t) j++;
      const a = s[j];
      const b = s[Math.min(j + 1, s.length - 1)];
      const f = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
      out.push([0, 1, 2].map((k) => a.v[k] + (b.v[k] - a.v[k]) * f) as [number, number, number]);
    }
    const mean = [0, 1, 2].map((k) => out.reduce((acc, v) => acc + v[k], 0) / out.length);
    return out.map((v) => [v[0] - mean[0], v[1] - mean[1], v[2] - mean[2]]);
  }

  read(now: number): CadenceReading {
    const sig = this.resampled(now);
    if (!sig) return { rpm: 0, quality: 0 };
    const n = sig.length;
    const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const energy = sig.reduce((acc, v) => acc + dot(v, v), 0);
    if (Math.sqrt(energy / n) < MIN_STD) return { rpm: 0, quality: 0 };
    const r = (lag: number) => {
      let s = 0;
      let e1 = 0;
      let e2 = 0;
      for (let i = 0; i + lag < n; i++) {
        s += dot(sig[i], sig[i + lag]);
        e1 += dot(sig[i], sig[i]);
        e2 += dot(sig[i + lag], sig[i + lag]);
      }
      return e1 && e2 ? s / Math.sqrt(e1 * e2) : 0;
    };
    const lo = Math.round(MIN_LAG_S * RATE_HZ);
    const hi = Math.round(MAX_LAG_S * RATE_HZ);
    const rs: number[] = [];
    for (let l = 0; l <= hi; l++) rs[l] = l < lo ? -Infinity : r(l);
    // premier sommet local qui atteint 85 % du meilleur : évite de prendre deux tours pour un
    const best = Math.max(...rs.slice(lo));
    let lag = -1;
    for (let l = lo; l <= hi; l++) {
      const peak = rs[l] >= (rs[l - 1] ?? -Infinity) && rs[l] >= (rs[l + 1] ?? -Infinity);
      if (peak && rs[l] >= best * 0.85) {
        lag = l;
        break;
      }
    }
    if (lag < 0 || best < MIN_QUALITY) return { rpm: 0, quality: Math.max(0, best) };
    // affinage parabolique autour du sommet
    const y0 = rs[lag - 1] ?? rs[lag];
    const y2 = rs[lag + 1] ?? rs[lag];
    const den = y0 - 2 * rs[lag] + y2;
    const exact = lag + (den < 0 ? (0.5 * (y0 - y2)) / den : 0);
    return { rpm: Math.round(60 / (exact / RATE_HZ)), quality: Math.round(rs[lag] * 100) / 100 };
  }
}

/**
 * Puissance ESTIMÉE (pas de capteur de puissance) : 2 W/kg à 90 tr/min sur le plat, au carré de la cadence,
 * plus dure en montée et dans les grands braquets (la pente envoyée par l'app tient compte des vitesses).
 */
export function estimatePower(rpm: number, gradePct: number, weightKg = 75): number {
  if (rpm < 25) return 0;
  const base = 2 * weightKg * (rpm / 90) ** 2;
  const hill = Math.min(2.5, Math.max(0.4, 1 + gradePct * 0.08));
  return Math.round(base * hill);
}
