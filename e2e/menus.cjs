// Menus de jeu : barre du joueur, départ rapide « Rouler », étapes numérotées de la préparation, cartes des mondes.
// Lancer `npm run dev` puis `node e2e/menus.cjs`.
const { chromium } = require('playwright');
const { passLoading, endRide } = require('./nav.cjs');
const { fake, IPAD_UA } = require('./bluefy-quirks.cjs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [menus] ${label}`); if (!cond) process.exitCode = 1; };
const current = (p) => p.locator('.screen:not([hidden]) .stepper [aria-current="step"]').innerText();

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, userAgent: IPAD_UA, hasTouch: true });
  await ctx.addInitScript(() => localStorage.setItem('bikecake.quality.v1', 'low'));
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(fake, 'normal');
  await p.goto(URL0);

  check(/Niv\. 1/.test(await p.locator('.player-chip').innerText()), 'barre du joueur : niveau affiché en haut');
  await p.locator('.player-chip').click();
  check(await p.locator('.screen[aria-label="Profil"]').isVisible(), 'la barre du joueur mène au profil');
  await p.locator('.navbar').getByRole('button', { name: 'Accueil', exact: true }).click();

  // Étapes : Solo → Balade → Départ
  await p.locator('.screen[aria-label="Accueil"] .mode-grid').getByRole('button', { name: 'Solo', exact: true }).click();
  check(/Activité/.test(await current(p)), 'étape 2 : Activité');
  await p.locator('.screen[aria-label="Solo"] .mode-grid').getByRole('button', { name: 'Entraînement', exact: true }).click();
  check(/Départ/.test(await current(p)), 'étape 3 : Départ');
  const cards = await p.locator('.world-card-btn').count();
  check(cards === 4, `cartes des mondes illustrées (${cards})`);
  await p.locator('.world-card-btn', { hasText: 'Hauts-Sommets' }).click();
  await p.waitForTimeout(900);
  const top = await p.locator('#monde-montagne').boundingBox();
  check(top && top.y < 300, 'une carte de monde mène à ses routes');
  await p.locator('.screen[aria-label="Départ"] li.selected').getByRole('button', { name: /Partir d’ici/ }).click();
  check(/Séance/.test(await current(p)), 'étape 4 : Séance');
  await p.locator('.screen:not([hidden]) .stepper').getByRole('button', { name: /Activité|Entraînement/ }).click();
  check(await p.locator('.screen[aria-label="Solo"]').isVisible(), 'une étape faite se rouvre d’un toucher');

  // Départ rapide depuis l'accueil
  await p.getByRole('button', { name: 'Rechercher le trainer' }).first().click();
  await p.waitForFunction(() => document.querySelector('.device')?.innerText.includes('Connecté'), null, { timeout: 15_000 }).catch(() => {});
  await p.locator('.navbar').getByRole('button', { name: 'Accueil', exact: true }).click();
  await p.getByRole('button', { name: /^Rouler : balade sur/ }).click();
  check(/Solo · Balade/i.test(await p.locator('.world-loading').innerText().catch(() => '')), 'départ rapide : chargement du monde, balade solo');
  await passLoading(p);
  check(await p.locator('.screen[aria-label="Rouler"]').isVisible() && /Enregistrement/.test(await p.locator('.ride').innerText()), 'départ rapide : on roule, la sortie s’enregistre');
  await p.waitForTimeout(1500);
  await endRide(p);
  check(errors.length === 0, `aucune erreur JavaScript ${errors.join(' ')}`);
  await b.close();
})();
