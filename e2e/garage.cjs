// Garage : modèles (vélo, roues, casque, lunettes) et couleurs ; l'aperçu 3D se reconstruit, le choix est gardé
// et le cycliste du monde 3D le reprend. Lancer `npm run dev` puis `node e2e/garage.cjs`.
const { chromium } = require('playwright');
const { nav } = require('./nav.cjs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [garage] ${label}`); if (!cond) process.exitCode = 1; };

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(() => { localStorage.setItem('bikecake.onboarded.v1', '1'); localStorage.setItem('bikecake.quality.v1', 'low'); });
  await p.goto(URL0);
  await nav(p, 'Garage');
  await p.waitForFunction(() => !document.querySelector('.garage-msg'), null, { timeout: 90_000 }).catch(() => {});
  await p.waitForTimeout(800);
  const shot0 = await p.locator('.garage-canvas').screenshot();
  for (const g of ['Modèle', 'Roues', 'Casque', 'Lunettes', 'Cuissard', 'Chaussettes']) check(await p.getByRole('radiogroup', { name: g, exact: true }).isVisible(), `choix « ${g} » proposé`);
  await p.getByRole('radiogroup', { name: 'Modèle' }).getByRole('radio', { name: 'Aéro' }).click();
  await p.getByRole('radiogroup', { name: 'Roues' }).getByRole('radio', { name: 'Lenticulaire' }).click();
  await p.getByRole('radiogroup', { name: 'Casque', exact: true }).getByRole('radio', { name: 'Aéro' }).click();
  await p.getByRole('radiogroup', { name: 'Lunettes' }).getByRole('radio', { name: 'Sans' }).click();
  await p.getByRole('radiogroup', { name: 'Cuissard' }).getByRole('radio').nth(2).click();
  await p.waitForTimeout(1500);
  const shot1 = await p.locator('.garage-canvas').screenshot();
  check(!shot0.equals(shot1), 'l’aperçu 3D change avec les modèles choisis');
  check(/Roue arrière pleine/.test(await p.locator('.garage').innerText()), 'le modèle choisi est expliqué');
  const saved = JSON.parse(await p.evaluate(() => localStorage.getItem('bikecake.look.v1')));
  check(saved.bike === 'aero' && saved.wheels === 'disc' && saved.helmetModel === 'aero' && saved.glasses === false && saved.shorts === '#7a1f3d', 'choix gardés');
  await p.reload();
  await nav(p, 'Garage');
  check(await p.getByRole('radiogroup', { name: 'Modèle' }).getByRole('radio', { name: 'Aéro' }).getAttribute('aria-checked') === 'true', 'après rechargement : vélo aéro toujours choisi');
  await nav(p, 'Rouler');
  await p.waitForFunction(() => !document.querySelector('.world-msg'), null, { timeout: 90_000 }).catch(() => {});
  await p.waitForTimeout(1500);
  check(errors.length === 0, `la 3D roule avec ce cycliste, aucune erreur ${errors.join(' ')}`);
  await b.close();
})();
