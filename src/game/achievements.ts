// Quêtes d'atelier : chaque étape du développement et du test devient un succès.

export interface Achievement {
  id: string;
  title: string;
  desc: string;
  xp: number;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'rehearsal', title: 'Répétition générale', desc: 'Lancer le mode démo.', xp: 20 },
  { id: 'first-contact', title: 'Premier contact', desc: 'Connecter un vrai home trainer.', xp: 100 },
  { id: 'first-turns', title: 'Premiers tours', desc: 'Pédaler : le trainer renvoie puissance, vitesse ou cadence.', xp: 50 },
  { id: 'heart', title: 'Cœur branché', desc: 'Connecter une ceinture cardio.', xp: 40 },
  { id: 'climb', title: 'Ça grimpe', desc: 'Faire accepter une pente de 5 % ou plus au trainer.', xp: 80 },
  { id: 'metronome', title: 'Métronome', desc: 'En ERG, tenir la cible à ±5 % pendant 30 s.', xp: 120 },
  { id: 'phoenix', title: 'Phénix', desc: 'Survivre à une coupure Bluetooth : reconnexion automatique.', xp: 80 },
  { id: 'mechanic', title: 'Mécano', desc: 'Copier le rapport de diagnostic.', xp: 30 },
  { id: 'ten-minutes', title: 'Échauffement', desc: 'Rouler 10 minutes sur le vrai trainer.', xp: 100 },
  { id: 'first-ride', title: 'Première fournée', desc: 'Enregistrer une sortie complète.', xp: 100 },
  { id: 'lap', title: 'Tour complet', desc: 'Boucler un tour complet d’un parcours pendant une sortie.', xp: 150 },
  { id: 'strava', title: 'Vitrine', desc: 'Envoyer une sortie sur Strava.', xp: 100 },
  { id: 'recipe', title: 'Recette suivie', desc: 'Terminer un entraînement structuré jusqu’au bout.', xp: 150 },
  { id: 'weigh-in', title: 'La pesée', desc: 'Faire un test FTP en rampe.', xp: 120 },
  { id: 'pb', title: 'Record maison', desc: 'Signer un temps sur un segment chronométré.', xp: 120 },
  { id: 'terroir', title: 'Terroir', desc: 'Importer une route GPX et y rouler 1 km pendant une sortie.', xp: 150 },
  { id: 'peloton', title: 'Peloton', desc: 'Rouler en ligne avec au moins un autre cycliste.', xp: 120 },
  { id: 'draft', title: 'Dans la roue', desc: 'Profiter de l’aspiration d’un autre cycliste pendant 10 s.', xp: 100 },
  { id: 'race', title: 'Dossard', desc: 'Terminer une course.', xp: 120 },
  { id: 'podium', title: 'Sur le plateau', desc: 'Finir sur le podium d’une course d’au moins 3 cyclistes.', xp: 150 },
  { id: 'win', title: 'Cerise sur le gâteau', desc: 'Gagner une course.', xp: 250 },
  { id: 'click', title: 'Déclic', desc: 'Passer une vitesse avec le Zwift Click.', xp: 80 },
  { id: 'first-slice', title: 'Première part', desc: 'Produire 350 kJ : une part de gâteau brûlée.', xp: 150 },
];

/** Paliers de niveau, en XP cumulée. */
export const LEVELS = [
  { xp: 0, name: 'Pâte crue' },
  { xp: 100, name: 'Génoise' },
  { xp: 250, name: 'Biscuit roulé' },
  { xp: 500, name: 'Fraisier' },
  { xp: 900, name: 'Forêt-noire' },
  { xp: 1400, name: 'Pièce montée' },
];

/** Travail mécanique d'une part de gâteau (≈ 350 kcal brûlées, rendement humain ≈ 24 %). */
export const KJ_PER_SLICE = 350;
/** XP gagnée en roulant : 1 XP par 10 kJ. */
export const KJ_PER_XP = 10;

export function levelFor(xp: number) {
  let i = 0;
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1].xp) i++;
  const cur = LEVELS[i];
  const next = LEVELS[i + 1];
  return {
    index: i + 1,
    name: cur.name,
    progress: next ? (xp - cur.xp) / (next.xp - cur.xp) : 1,
    toNext: next ? next.xp - xp : 0,
  };
}
