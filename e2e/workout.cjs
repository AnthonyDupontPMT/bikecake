// Phase 3 de bout en bout : import .zwo, séance ERG complète, sortie enregistrée et envoyée (Strava simulé),
// éditeur de séance, test FTP en rampe. Lancer `npm run dev` puis `node e2e/workout.cjs`.
const { nav, waitConnected, passLoading } = require('./nav.cjs');
const { chromium } = require('playwright');
const { fake, IPAD_UA } = require('./bluefy-quirks.cjs');
const fs = require('fs');
const os = require('os');
const path = require('path');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [séance] ${label}`); if (!cond) process.exitCode = 1; };

const ZWO = `<workout_file><name>Mini-tarte</name><description>Test court</description><workout>
  <SteadyState Duration="8" Power="0.6"/>
  <IntervalsT Repeat="2" OnDuration="4" OffDuration="3" OnPower="1.2" OffPower="0.5"/>
  <FreeRide Duration="3"/>
  <Cooldown Duration="4" PowerLow="0.6" PowerHigh="0.4"/>
</workout></workout_file>`;

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, userAgent: IPAD_UA, hasTouch: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(fake, 'normal');
  await p.addInitScript(() => {
    if (!localStorage.getItem('bikecake.strava.v1')) localStorage.setItem('bikecake.strava.v1', JSON.stringify({ access_token: 'A', refresh_token: 'R', expires_at: Date.now() / 1000 + 3600 }));
  });
  await ctx.route('**/api/strava/**', (route) => {
    const u = new URL(route.request().url()).pathname;
    if (u === '/api/strava/config') return route.fulfill({ json: { enabled: true, clientId: '4242' } });
    if (u === '/api/strava/upload') return route.fulfill({ status: 201, json: { id: 5 } });
    if (u === '/api/strava/upload/5') return route.fulfill({ json: { id: 5, activity_id: 1234 } });
    return route.fulfill({ status: 404, json: {} });
  });

  await p.goto(URL0);
  await p.getByRole('button', { name: 'Rechercher le trainer' }).click();
  await waitConnected(p);
  check((await p.locator('.device').first().innerText()).includes('Connecté'), 'trainer connecté');

  // FTP
  await nav(p, 'Séances');
  await p.locator('#ftp').fill('250');
  await p.locator('#ftp').press('Enter');
  check((await p.evaluate(() => localStorage.getItem('bikecake.ftp.v1'))) === '250', 'FTP réglée à 250 W et gardée');

  // Import .zwo
  const file = path.join(os.tmpdir(), 'mini-tarte.zwo');
  fs.writeFileSync(file, ZWO);
  await p.locator('input[aria-label="Fichier .zwo"]').setInputFiles(file);
  await p.waitForTimeout(300);
  check(/« Mini-tarte » importé/.test(await p.locator('.workout').innerText()), '.zwo importé dans la bibliothèque');
  const bad = path.join(os.tmpdir(), 'pas-un-zwo.zwo');
  fs.writeFileSync(bad, '<gpx></gpx>');
  await p.locator('input[aria-label="Fichier .zwo"]').setInputFiles(bad);
  await p.waitForTimeout(300);
  check(/Import impossible/.test(await p.locator('.workout').innerText()), 'fichier invalide : erreur claire');

  // Lancer la séance importée
  const card = p.locator('.wo-list li', { hasText: 'Mini-tarte' });
  const writesBefore = await p.evaluate(() => window.__writes.length);
  await card.getByRole('button', { name: 'Lancer' }).click();
  check(/Séance Mini-tarte/.test(await p.locator('.world-loading').innerText().catch(() => '')), 'écran de chargement du monde : la séance est annoncée');
  await passLoading(p);
  await p.waitForTimeout(1500);
  check(/Enregistrement/.test(await p.locator('.ride').innerText()), 'la sortie démarre avec la séance');
  check(/Pilotée par la séance « Mini-tarte »/.test(await p.locator('.control').innerText()) && !(await p.locator('.control .tabs').isVisible()), 'la séance pilote le trainer (onglets masqués)');
  await p.waitForTimeout(8000);
  await p.waitForTimeout(6000);
  const ergs = await p.evaluate((n) => window.__writes.slice(n).filter((a) => a[0] === 0x05).map((a) => a[1] | (a[2] << 8)), writesBefore);
  check(ergs.includes(150) && ergs.includes(300) && ergs.includes(125), `consignes ERG suivies : ${[...new Set(ergs)].join(', ')} W`);
  check(/W/.test(await p.locator('.metrics').innerText()) && (await p.evaluate(() => window.__power)) > 100, 'le trainer tient les watts demandés');
  await p.waitForTimeout(16_000);
  const fin = await p.locator('.finish').innerText().catch(() => '');
  check(/Séance réussie/.test(fin) && /Mini-tarte/.test(fin), 'séance terminée jusqu’au bout : écran « Séance réussie »');
  await p.locator('.finish').getByRole('button', { name: 'Voir mes sorties' }).click();
  await p.waitForTimeout(300);
  const rides = await p.locator('.rides').innerText();
  check(/Bravo/.test(rides) && /Mini-tarte/.test(await p.locator('#ride-name').inputValue()), 'sortie enregistrée sous le nom de la séance');
  check(!(await p.locator('.navbar').getByRole('button', { name: 'En selle' }).count()), 'enregistrement arrêté à la fin de la séance');
  const quests = (await p.locator('.quests .done').allTextContents()).join(' ');
  check(/Séance complète/.test(quests) && /Première sortie/.test(quests), 'quêtes « Séance complète » et « Première sortie »');
  await p.locator('.summary').getByRole('button', { name: 'Envoyer à Strava' }).click();
  await p.waitForSelector('.summary >> text=Voir sur Strava', { timeout: 10_000 }).catch(() => {});
  check(await p.locator('.summary').getByRole('link', { name: 'Voir sur Strava' }).isVisible(), 'critère du plan : séance structurée terminée et envoyée (Strava simulé)');
  await nav(p, 'Rouler');
  check(await p.locator('.control .tabs').isVisible(), 'après la séance, les onglets reviennent');

  // Éditeur
  await nav(p, 'Séances');
  await p.getByRole('button', { name: 'Créer une séance' }).click();
  await p.locator('#wo-name').fill('Tarte maison');
  await p.getByRole('button', { name: '+ Ajouter un bloc' }).click();
  await p.getByLabel('Type du bloc 3').selectOption('intervals');
  await p.getByRole('button', { name: /^Enregistrer/ }).click();
  check(await p.locator('.wo-list li', { hasText: 'Tarte maison' }).isVisible(), 'séance créée avec l’éditeur et ajoutée');

  // Test FTP en rampe (raccourci : on saute l'échauffement, puis 62 s d'effort)
  await nav(p, 'Séances');
  await p.locator('.wo-list li', { hasText: 'Test FTP' }).getByRole('button', { name: 'Lancer' }).click();
  await passLoading(p);
  await p.waitForTimeout(600);
  await p.getByRole('button', { name: 'Passer le bloc' }).click();
  await p.getByRole('button', { name: 'Passer le bloc' }).click();
  await p.waitForTimeout(62_000);
  await p.getByRole('button', { name: /Je n’en peux plus/ }).click();
  await p.getByRole('button', { name: /fin du test/ }).click();
  await p.waitForTimeout(800);
  const ftpText = await p.locator('.finish').innerText();
  const est = Number((ftpText.match(/FTP estimée : (\d+) W/) || [])[1]);
  check(est >= 70 && est <= 95, `test FTP : FTP estimée ${est} W (meilleure minute ≈ 100–120 W × 75 %)`);
  await p.locator('.finish').getByRole('button', { name: /Adopter cette FTP/ }).click();
  check(/Nouvelle FTP/.test(await p.locator('.finish').innerText()), 'écran de fin : FTP adoptée confirmée');
  await p.locator('.finish').getByRole('button', { name: 'Retour à l’accueil' }).click();
  check((await p.locator('#ftp').inputValue()) === String(est), 'FTP adoptée');
  check(/Test FTP/.test((await p.locator('.quests .done').allTextContents()).join(' ')), 'quête « Test FTP »');

  check(errors.length === 0, `aucune erreur JavaScript ${errors.join(' ')}`);
  if (process.argv[2]) await p.screenshot({ path: `${process.argv[2]}/workout.png`, fullPage: true });
  await b.close();
})();
