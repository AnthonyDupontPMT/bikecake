// Entraînements structurés : blocs en % de FTP (ou en watts pour le test en rampe).

export type Block =
  | { type: 'steady'; durationS: number; pct: number; cadence?: number }
  | { type: 'ramp'; durationS: number; fromPct: number; toPct: number }
  | { type: 'intervals'; repeat: number; onS: number; onPct: number; offS: number; offPct: number }
  | { type: 'free'; durationS: number };

export interface Workout {
  id: string;
  name: string;
  description?: string;
  blocks: Block[];
  /** Puissances en watts absolus au lieu de % de FTP (test en rampe). */
  absolute?: boolean;
  /** Test FTP : calcule la FTP à la fin. */
  ftpTest?: boolean;
  builtIn?: boolean;
}

/** Un pas élémentaire, après dépliage des intervalles. */
export interface Step {
  startS: number;
  durationS: number;
  /** Cible en début et fin de pas (% FTP ou W) ; null = roue libre (pas d'ERG). */
  from: number | null;
  to: number | null;
  label: string;
}

export function expand(w: Workout): Step[] {
  const steps: Step[] = [];
  let t = 0;
  const push = (durationS: number, from: number | null, to: number | null, label: string) => {
    if (durationS <= 0) return;
    steps.push({ startS: t, durationS, from, to, label });
    t += durationS;
  };
  for (const b of w.blocks) {
    if (b.type === 'steady') push(b.durationS, b.pct, b.pct, 'Bloc');
    else if (b.type === 'ramp') push(b.durationS, b.fromPct, b.toPct, b.fromPct < b.toPct ? 'Montée' : 'Descente');
    else if (b.type === 'free') push(b.durationS, null, null, 'Roue libre');
    else
      for (let i = 0; i < b.repeat; i++) {
        push(b.onS, b.onPct, b.onPct, `Effort ${i + 1}/${b.repeat}`);
        push(b.offS, b.offPct, b.offPct, `Récup ${i + 1}/${b.repeat}`);
      }
  }
  return steps;
}

export const totalDuration = (w: Workout | Step[]) => {
  const steps = Array.isArray(w) ? w : expand(w);
  const last = steps[steps.length - 1];
  return last ? last.startS + last.durationS : 0;
};

export function stepIndexAt(steps: Step[], t: number): number {
  for (let i = 0; i < steps.length; i++) if (t < steps[i].startS + steps[i].durationS) return i;
  return -1;
}

/** Cible à l'instant t (même unité que le pas), ou null en roue libre / après la fin. */
export function targetAt(steps: Step[], t: number): number | null {
  const i = stepIndexAt(steps, t);
  if (i < 0) return null;
  const s = steps[i];
  if (s.from === null || s.to === null) return null;
  return s.from + ((s.to - s.from) * (t - s.startS)) / s.durationS;
}

/** Cible en watts, arrondie à 5 W (évite d'inonder le trainer pendant une rampe). */
export function targetWatts(w: Workout, steps: Step[], t: number, ftp: number, intensity = 1): number | null {
  const v = targetAt(steps, t);
  if (v === null) return null;
  const watts = (w.absolute ? v : (v / 100) * ftp) * intensity;
  return Math.max(0, Math.round(watts / 5) * 5);
}

export const ZONES = [
  { max: 55, name: 'Récupération', color: '#8aa3b3' },
  { max: 75, name: 'Endurance', color: '#6cb8ff' },
  { max: 90, name: 'Tempo', color: '#4fd1a5' },
  { max: 105, name: 'Seuil', color: '#ffd166' },
  { max: 120, name: 'VO2max', color: '#ffb347' },
  { max: Infinity, name: 'Anaérobie', color: '#ff5d8f' },
];
export const zoneFor = (pct: number) => ZONES.find((z) => pct < z.max) ?? ZONES[ZONES.length - 1];

/** Score de charge (TSS approximatif) pour présenter la séance. */
export function stressScore(w: Workout, ftp = 200): number {
  let sum = 0;
  for (const s of expand(w)) {
    if (s.from === null || s.to === null) continue;
    const mid = (s.from + s.to) / 2;
    const pct = w.absolute ? (mid / ftp) * 100 : mid;
    sum += s.durationS * (pct / 100) ** 2;
  }
  return Math.round((sum / 3600) * 100);
}

const min = (m: number) => m * 60;

/** Bibliothèque d'origine BikeCake. */
export const BUILT_IN: Workout[] = [
  {
    id: 'genoise', name: 'Endurance', builtIn: true,
    description: 'Endurance douce, 45 min : la base de tout.',
    blocks: [
      { type: 'ramp', durationS: min(8), fromPct: 45, toPct: 65 },
      { type: 'steady', durationS: min(30), pct: 68 },
      { type: 'ramp', durationS: min(7), fromPct: 60, toPct: 45 },
    ],
  },
  {
    id: 'mille-feuille', name: 'Seuil 5 × 5', builtIn: true,
    description: '5 × 5 min au seuil. 55 min.',
    blocks: [
      { type: 'ramp', durationS: min(10), fromPct: 45, toPct: 75 },
      { type: 'intervals', repeat: 5, onS: min(5), onPct: 96, offS: min(3), offPct: 55 },
      { type: 'ramp', durationS: min(5), fromPct: 60, toPct: 45 },
    ],
  },
  {
    id: 'eclairs', name: 'Intervalles 30/30', builtIn: true,
    description: '2 séries de 8 × 30 s / 30 s à VO2max. 40 min.',
    blocks: [
      { type: 'ramp', durationS: min(10), fromPct: 45, toPct: 75 },
      { type: 'intervals', repeat: 8, onS: 30, onPct: 120, offS: 30, offPct: 50 },
      { type: 'steady', durationS: min(5), pct: 50 },
      { type: 'intervals', repeat: 8, onS: 30, onPct: 120, offS: 30, offPct: 50 },
      { type: 'ramp', durationS: min(9), fromPct: 60, toPct: 45 },
    ],
  },
  {
    id: 'chouquette', name: 'Endurance 20 min', builtIn: true,
    description: 'Endurance courte, 20 min : quand on a peu de temps.',
    blocks: [
      { type: 'ramp', durationS: min(4), fromPct: 45, toPct: 65 },
      { type: 'steady', durationS: min(12), pct: 70 },
      { type: 'ramp', durationS: min(4), fromPct: 60, toPct: 45 },
    ],
  },
  {
    id: 'macaron', name: 'Express 20 min', builtIn: true,
    description: '3 × 2 min au seuil, 1 min de récupération. 20 min.',
    blocks: [
      { type: 'ramp', durationS: min(5), fromPct: 45, toPct: 70 },
      { type: 'intervals', repeat: 3, onS: min(2), onPct: 95, offS: min(1), offPct: 55 },
      { type: 'ramp', durationS: min(6), fromPct: 60, toPct: 45 },
    ],
  },
  {
    id: 'cannele', name: 'Tempo 30 min', builtIn: true,
    description: '2 × 8 min en tempo, 2 min de récupération. 30 min.',
    blocks: [
      { type: 'ramp', durationS: min(6), fromPct: 45, toPct: 70 },
      { type: 'intervals', repeat: 2, onS: min(8), onPct: 85, offS: min(2), offPct: 55 },
      { type: 'ramp', durationS: min(4), fromPct: 60, toPct: 45 },
    ],
  },
  {
    id: 'financier', name: 'Pyramide 30 min', builtIn: true,
    description: '1-2-3-2-1 min de plus en plus fort, puis on redescend. 30 min.',
    blocks: [
      { type: 'ramp', durationS: min(6), fromPct: 45, toPct: 70 },
      { type: 'steady', durationS: min(1), pct: 90 },
      { type: 'steady', durationS: min(1), pct: 55 },
      { type: 'steady', durationS: min(2), pct: 100 },
      { type: 'steady', durationS: min(1), pct: 55 },
      { type: 'steady', durationS: min(3), pct: 105 },
      { type: 'steady', durationS: min(1), pct: 55 },
      { type: 'steady', durationS: min(2), pct: 100 },
      { type: 'steady', durationS: min(1), pct: 55 },
      { type: 'steady', durationS: min(1), pct: 90 },
      { type: 'steady', durationS: min(6), pct: 65 },
      { type: 'ramp', durationS: min(5), fromPct: 60, toPct: 45 },
    ],
  },
  {
    id: 'pain-perdu', name: 'Récupération active', builtIn: true,
    description: 'Récupération active, 30 min, sans forcer.',
    blocks: [{ type: 'steady', durationS: min(30), pct: 50 }],
  },
  {
    id: 'pesee', name: 'Test FTP (rampe)', builtIn: true, absolute: true, ftpTest: true,
    description: '5 min d’échauffement, puis +20 W chaque minute dès 100 W, jusqu’à ne plus pouvoir. FTP = 75 % de la meilleure minute.',
    blocks: [
      { type: 'steady', durationS: min(3), pct: 80 },
      { type: 'steady', durationS: min(2), pct: 100 },
      ...Array.from({ length: 30 }, (_, i): Block => ({ type: 'steady', durationS: 60, pct: 100 + 20 * i })),
    ],
  },
];
