// Aller à un écran de l'app (barre de navigation), si on n'y est pas déjà.
async function nav(p, label) {
  const b = p.locator('.navbar').getByRole('button', { name: label, exact: true });
  if ((await b.getAttribute('aria-current')) !== 'page') {
    await b.click();
    await p.waitForTimeout(300);
  }
}
module.exports = { nav };
