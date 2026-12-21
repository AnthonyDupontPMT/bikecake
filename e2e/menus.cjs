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
  // Les tuiles d'activité ont leur couleur (pas de tuile pâle, comme désactivée)
  const bgs = await p.locator('.screen[aria-label="Solo"] .mode-tile').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundImage));
  check(bgs.length === 3 && bgs.every((x) => x.includes('gradient')), `tuiles Balade, Entraînement, Course en couleur (${bgs.length})`);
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
  await p.locator('.ride-panel').getByRole('button', { name: 'Retour à la route ›' }).click();
  check(!(await p.locator('.ride-panel').isVisible()), 'menu de la sortie : « Retour à la route » le ferme');
  await endRide(p);  // le menu de la sortie est resté ouvert (Terminer s'y trouve)
  // Une autre route ensuite : la 3D doit s'afficher, menu fermé (sur iPhone, il couvrait la route)
  await p.locator('.navbar').getByRole('button', { name: 'Accueil', exact: true }).click();
  await p.getByRole('button', { name: 'Changer de route' }).click();
  await p.locator('.screen[aria-label="Départ"] li', { hasText: 'Col du Belvédère' }).getByRole('button', { name: /Partir d’ici/ }).click();
  await passLoading(p, 120_000, { menu: false });
  await p.waitForFunction(() => !document.querySelector('.world .world-msg'), null, { timeout: 90_000 }).catch(() => {});
  check(!(await p.locator('.ride-panel').isVisible()) && await p.locator('.world-canvas').isVisible() && !(await p.locator('.world .world-msg').count()), 'route suivante : la 3D s’affiche, le menu de la sortie est fermé');
  await endRide(p);

  // Garde-fou mémoire : la page redémarre juste après l'entrée en selle (comme iOS quand la mémoire manque)
  const ctx2 = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const q = await ctx2.newPage();
  await q.addInitScript(() => {
    localStorage.setItem('bikecake.onboarded.v1', '1');
    if (localStorage.getItem('test.crashed') === '1') {
      // 2e chargement : la page « a planté » en entrant dans la 3D (le garde-fou est resté posé)
      localStorage.setItem('test.crashed', '2');
      sessionStorage.setItem('bikecake.rideGuard', String(Date.now()));
    }
  });
  await q.goto(URL0);
  check(await q.evaluate(() => localStorage.getItem('bikecake.quality.v1')) === null, 'qualité « auto » au départ');
  await q.evaluate(() => localStorage.setItem('test.crashed', '1'));
  await q.reload();
  await q.waitForTimeout(800);
  check(await q.evaluate(() => localStorage.getItem('bikecake.quality.v1')) === 'high', 'redémarrage en ouvrant la 3D : qualité « Belle » activée (au lieu de Photo)');
  check(/manquait de mémoire/.test(await q.locator('.crash-notice').innerText().catch(() => '')), 'redémarrage : l’app l’explique sur l’accueil');
  await q.reload();
  await q.waitForTimeout(500);
  check(!(await q.locator('.crash-notice').count()), 'rechargement normal : pas d’alerte');
  await ctx2.close();

  // Après une sortie, l'accueil défile de nouveau (iPhone : le blocage de la vue de jeu restait actif)
  const ph = await b.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  const r = await ph.newPage();
  await r.addInitScript(fake, 'normal');
  await r.goto(URL0);
  await r.getByRole('button', { name: /^Rouler : balade sur/ }).click();
  await passLoading(r);
  check(await r.evaluate(() => getComputedStyle(document.body).overflow === 'hidden'), 'vue de jeu : la page ne défile pas sous la route');
  await r.locator('.ride-panel').getByRole('button', { name: '‹ Accueil' }).click();
  await r.waitForTimeout(300);
  await r.evaluate(() => window.scrollTo(0, 600));
  await r.waitForTimeout(200);
  const y = await r.evaluate(() => ({ y: window.scrollY, html: getComputedStyle(document.documentElement).overflow, body: getComputedStyle(document.body).overflow }));
  check(y.y > 100 && y.body !== 'hidden' && y.html !== 'hidden', `retour à l’accueil : la page défile de nouveau (${JSON.stringify(y)})`);
  await ph.close();

  check(errors.length === 0, `aucune erreur JavaScript ${errors.join(' ')}`);
  await b.close();
})();
