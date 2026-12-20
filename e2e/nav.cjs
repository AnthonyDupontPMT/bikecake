// Aller à un écran de l'app (barre de navigation), si on n'y est pas déjà.
async function nav(p, label) {
  const b = p.locator('.navbar').getByRole('button', { name: label, exact: true });
  if ((await b.getAttribute('aria-current')) !== 'page') {
    await b.click();
    await p.waitForTimeout(300);
  }
}
/**
 * Attend que le trainer soit connecté (carte « Connecté »), au plus 12 s, puis 1 s de mesures.
 * Remplace une attente fixe : la 3D en rendu logiciel (sans carte graphique) peut ralentir la connexion.
 */
async function waitConnected(p) {
  await p.waitForFunction(() => document.querySelector('.device')?.innerText.includes('Connecté'), null, { timeout: 12_000 }).catch(() => {});
  await p.waitForTimeout(1000);
}
module.exports = { nav, waitConnected };
