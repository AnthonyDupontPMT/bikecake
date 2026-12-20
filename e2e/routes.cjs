// Phase 5 de bout en bout : choix du parcours, import GPX d'une « montée locale », la rouler,
// segment chronométré et record. Lancer `npm run dev` puis `node e2e/routes.cjs [dossier]`.
const { nav, waitConnected, passLoading, endRide } = require('./nav.cjs');
const { chromium } = require('playwright');
const { fake, IPAD_UA } = require('./bluefy-quirks.cjs');
const { makeGpx } = require('./fixtures/make-gpx.cjs');
const fs = require('fs');
const os = require('os');
const path = require('path');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [routes] ${label}`); if (!cond) process.exitCode = 1; };

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, userAgent: IPAD_UA, hasTouch: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(fake, 'normal');
  // Ce test porte sur les routes et segments : 3D légère, pour que le rendu logiciel ne ralentisse pas la sortie
  await p.addInitScript(() => localStorage.setItem('bikecake.quality.v1', 'low'));
  await p.goto(URL0);
  await p.getByRole('button', { name: 'Rechercher le trainer' }).click();
  await waitConnected(p);
  await p.getByRole('tab', { name: 'Parcours' }).click();
  await p.waitForTimeout(500);

  const ready = () => p.waitForFunction(() => !document.querySelector('.world-msg'), null, { timeout: 60_000 }).catch(() => {});
  const hudGrade = async () => parseFloat((await p.locator('.hud-row').first().innerText()).match(/([+-]?[\d.]+)\s*%/)[1]);
  const lastSim = () => p.evaluate(() => { const w = window.__writes.filter((a) => a[0] === 0x11).pop(); return w && new DataView(Uint8Array.from(w).buffer).getInt16(3, true) / 100; });
  const routesCard = p.locator('.routes');

  await nav(p, 'Routes');
  const names = await routesCard.locator('.route-info strong').allInnerTexts();
  check(['Boucle des Collines', 'Col du Belvédère', 'Le Grand Plat', 'Les Quais', 'La Corniche', 'Route du Glacier'].every((n) => names.includes(n)), `routes au choix, par monde : ${names.join(', ')}`);

  // Choisir le Macaron
  await routesCard.locator('li', { hasText: 'Col du Belvédère' }).getByRole('button', { name: /Partir d’ici/ }).click();
  await passLoading(p);
  await ready();
  check(/Col du Belvédère/.test(await p.locator('.route-card').innerText()), 'route choisie : profil du Macaron');
  await p.evaluate(() => window.__bikecakeTeleport(2500));
  await p.waitForTimeout(1500);
  const g = await hudGrade();
  check(g > 5.5 && g < 6.5 && (await lastSim()) === Math.round(g * 2) / 2, `Macaron km 2,5 : ${g} % en 3D, ${await lastSim()} % au trainer`);

  // Import GPX invalide puis valide
  await nav(p, 'Routes');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpx-'));
  const bad = path.join(dir, 'vide.gpx');
  fs.writeFileSync(bad, '<gpx><trk><trkseg><trkpt lat="45" lon="-73"/><trkpt lat="45.1" lon="-73"/></trkseg></trk></gpx>');
  await p.locator('input[aria-label="Fichier GPX"]').setInputFiles(bad);
  await p.waitForTimeout(300);
  check(/Import impossible : .*altitude/.test(await routesCard.innerText()), 'GPX sans altitude : erreur claire');
  const good = path.join(dir, 'ma-montee.gpx');
  fs.writeFileSync(good, makeGpx());
  await p.locator('input[aria-label="Fichier GPX"]').setInputFiles(good);
  await p.waitForTimeout(500);
  const txt = await routesCard.innerText();
  check(/« Ma montée du dimanche » importée : 9\.0 km/.test(txt) && /Montée principale/.test(txt), 'montée locale importée (9 km), segment « Montée principale » détecté');

  // La choisir et la rouler
  await nav(p, 'Routes');
  check(/aller simple/.test(await routesCard.locator('li', { hasText: 'Ma montée du dimanche' }).innerText()), 'route GPX : aller simple reconnu');
  await routesCard.locator('li', { hasText: 'Ma montée du dimanche' }).getByRole('button', { name: /Partir d’ici/ }).click();
  await passLoading(p);
  await ready();
  check(/Enregistrement/.test(await p.locator('.ride').innerText()), 'balade lancée sur la route GPX : enregistrement en cours');
  await nav(p, 'Accueil');
  await p.locator('.screen[aria-label="Accueil"] .mode-grid').getByRole('button', { name: 'Solo', exact: true }).click();
  check(await p.getByRole('button', { name: 'Y retourner' }).isVisible(), 'pendant la sortie, on ne relance pas une autre sortie');
  await p.getByRole('button', { name: 'Y retourner' }).click();
  await p.waitForTimeout(300);
  // On « roule » par pas de 100 m (comme ~36 km/h accéléré) de 1,2 km à 5,8 km : tout le segment.
  for (let d = 1200; d <= 5800; d += 100) {
    await p.evaluate((x) => window.__bikecakeTeleport(x), d);
    await p.waitForTimeout(300);
    if (d === 3500) {
      await p.waitForTimeout(1500); // la consigne part 250 ms après chaque changement de pente
      const gg = await hudGrade();
      check(gg > 4 && gg < 9 && (await lastSim()) === Math.round(gg * 2) / 2, `dans la montée locale : ${gg} % en 3D = ${await lastSim()} % au trainer`);
      check(/Montée principale/.test(await p.locator('.hud').innerText()), 'chrono du segment affiché dans le tableau de bord');
    }
  }
  await p.waitForTimeout(500);
  const res = await p.locator('.seg-result').innerText().catch(() => '');
  check(/Montée principale : \d+:\d\d\.\d — premier record/.test(res), `segment terminé : « ${res} »`);
  const quests = (await p.locator('.quests .done').allTextContents()).join(' ');
  check(/Record maison/.test(quests) && /Terroir/.test(quests), 'quêtes « Record maison » et « Terroir »');
  check(/record \d+:\d\d/.test(await routesCard.locator('li.selected').innerText()), 'le record apparaît dans la liste des routes');
  await endRide(p, { keepFinish: true });
  check(/Record · |Record maison/.test(await p.locator('.finish').innerText()), 'écran de fin : le record du segment est fêté');
  await p.locator('.finish').getByRole('button', { name: 'Voir mes sorties' }).click();
  await p.waitForTimeout(300);
  check(/Bravo/.test(await p.locator('.rides').innerText()), 'sortie sur la montée locale enregistrée (prête pour Strava)');

  // Rechargement : route importée et choix conservés
  await p.reload();
  await p.getByRole('tab', { name: 'Parcours' }).click().catch(() => {});
  await p.waitForTimeout(800);
  check(/Ma montée du dimanche/.test(await p.locator('.routes li.selected').innerText().catch(() => '')), 'après rechargement : route importée toujours choisie');
  // Supprimer la route importée
  await nav(p, 'Routes');
  const li = p.locator('.routes li', { hasText: 'Ma montée du dimanche' });
  await li.getByRole('button', { name: 'Supprimer' }).click();
  await li.getByRole('button', { name: /Toucher encore/ }).click();
  await p.waitForTimeout(300);
  check((await p.locator('.routes li', { hasText: 'Ma montée du dimanche' }).count()) === 0 && /Boucle des Collines/.test(await p.locator('.routes li.selected').innerText()), 'route importée supprimée, retour à la Boucle des Collines');

  check(errors.length === 0, `aucune erreur JavaScript ${errors.join(' ')}`);
  if (process.argv[2]) await p.screenshot({ path: `${process.argv[2]}/routes.png`, fullPage: true });
  await b.close();
})();
