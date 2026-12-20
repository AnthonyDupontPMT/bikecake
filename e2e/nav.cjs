// Aller à un écran de l'app. Menu : Accueil, Rouler, Garage, Profil. Depuis l'accueil : Solo (→ Balade,
// Entraînement, Course), Monde libre, Salon privé. Les anciens noms d'écran restent compris.
const ALIAS = { Moi: 'Profil', Routes: 'Balade', 'Séances': 'Entraînement', Courses: 'Course', 'En ligne': 'Salon privé' };
const SOLO = ['Balade', 'Entraînement', 'Course'];
const ENTRIES = ['Solo', 'Monde libre', 'Salon privé'];
async function clickNav(p, label) {
  const b = p.locator('.navbar').getByRole('button', { name: label, exact: true });
  if ((await b.getAttribute('aria-current')) !== 'page' || label === 'Accueil') {
    await b.click({ noWaitAfter: true, timeout: 60_000 });
    // Première visite de Rouler : la 3D se prépare (quelques secondes sans carte graphique) ; on attend que la page réponde
    await p.waitForFunction(() => true, null, { timeout: 60_000 });
    await p.waitForTimeout(300);
  }
}
async function nav(p, label) {
  label = ALIAS[label] ?? label;
  if (SOLO.includes(label) || ENTRIES.includes(label)) {
    if (await p.locator(`.screen[aria-label="${label}"]`).isVisible()) return;
    await clickNav(p, 'Accueil');
    if (SOLO.includes(label)) {
      await p.locator('.screen[aria-label="Accueil"] .mode-grid').getByRole('button', { name: 'Solo', exact: true }).click();
      await p.locator('.screen[aria-label="Solo"] .mode-grid').getByRole('button', { name: label, exact: true }).click();
    } else await p.locator('.screen[aria-label="Accueil"] .mode-grid').getByRole('button', { name: label, exact: true }).click();
    await p.waitForTimeout(300);
    return;
  }
  await clickNav(p, label);
}
/**
 * Attend que le trainer soit connecté (carte « Connecté »), au plus 12 s, puis 1 s de mesures.
 * Remplace une attente fixe : la 3D en rendu logiciel (sans carte graphique) peut ralentir la connexion.
 */
async function waitConnected(p) {
  await p.waitForFunction(() => document.querySelector('.device')?.innerText.includes('Connecté'), null, { timeout: 12_000 }).catch(() => {});
  await p.waitForTimeout(1000);
  // l'app s'ouvre sur l'accueil : comme avant, on se met en selle une fois le trainer connecté
  // (sauf si une fenêtre est ouverte, comme l'accueil du premier lancement)
  if (!(await p.locator('[role="dialog"]').count())) await nav(p, 'Rouler');
}
module.exports = { nav, waitConnected };
