// Catégories par puissance relative (W/kg), comme les sas de départ.

export interface Category {
  id: 'A' | 'B' | 'C' | 'D';
  name: string;
  minWkg: number;
}

export const CATEGORIES: Category[] = [
  { id: 'A', name: 'A · Pièce montée', minWkg: 4 },
  { id: 'B', name: 'B · Fraisier', minWkg: 3.2 },
  { id: 'C', name: 'C · Mille-feuille', minWkg: 2.5 },
  { id: 'D', name: 'D · Génoise', minWkg: 0 },
];

export function categoryFor(wkg: number): Category {
  return CATEGORIES.find((c) => wkg >= c.minWkg) ?? CATEGORIES[CATEGORIES.length - 1];
}

/** Catégorie d'après la FTP et le poids (le sas où l'on s'inscrit). */
export const categoryFromFtp = (ftpW: number, weightKg: number) => categoryFor(ftpW / Math.max(30, weightKg));
