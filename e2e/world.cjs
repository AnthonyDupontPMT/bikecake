// Phase 4 de bout en bout : la 3D se construit, le cycliste avance, les montées en 3D sont celles
// envoyées au trainer, immersion et vitesses. Lancer `npm run dev` puis `node e2e/world.cjs [dossier]`.
const { waitConnected } = require('./nav.cjs');
const { chromium } = require('playwright');
const { fake, IPAD_UA } = require('./bluefy-quirks.cjs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [3D] ${label}`); if (!cond) process.exitCode = 1; };

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, userAgent: IPAD_UA, hasTouch: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(fake, 'normal');
  await p.goto(URL0);
  await p.getByRole('button', { name: 'Rechercher le trainer' }).click();
  await waitConnected(p);
  await p.getByRole('tab', { name: 'Parcours' }).click();
  const t0 = Date.now();
  await p.waitForFunction(() => !document.querySelector('.world-msg'), null, { timeout: 60_000 }).catch(() => {});
  const built = Date.now() - t0;
  check((await p.locator('.world-msg').count()) === 0, `monde 3D construit (${built} ms en rendu logiciel)`);

  const shot1 = await p.locator('.world-canvas').screenshot();
  await p.waitForTimeout(3000);
  const shot2 = await p.locator('.world-canvas').screenshot();
  check(shot1.length > 20_000, 'la vue 3D n’est pas vide');
  check(!shot1.equals(shot2), 'le cycliste avance (l’image change)');
  const fps = parseInt(await p.locator('.fps').innerText(), 10);
  check(fps >= 6, `fluidité : ${fps} images/s (rendu logiciel, sans carte graphique)`);

  const hudGrade = async () => parseFloat((await p.locator('.hud-row').innerText()).match(/([+-]?[\d.]+)\s*%/)[1]);
  const lastSim = () => p.evaluate(() => { const w = window.__writes.filter((a) => a[0] === 0x11).pop(); return w && new DataView(Uint8Array.from(w).buffer).getInt16(3, true) / 100; });

  // Téléportation dans la montée (km 2,8 : +5,25 %), comme après 2,8 km de route
  await p.evaluate(() => window.__bikecakeTeleport(2800));
  await p.waitForTimeout(1500);
  const g = await hudGrade();
  const sent = await lastSim();
  check(Math.abs(g - 5.25) < 0.2, `3D : pente affichée dans la montée ${g} %`);
  check(sent === Math.round(g * 2) / 2, `critère du plan : la pente 3D (${g} %) est celle envoyée au trainer (${sent} %)`);
  const arches = await p.evaluate(() => window.__bikecake3d?.arches ?? []);
  check(arches.includes('Fin du segment'), `arche virtuelle du segment devant soi (${arches.join(', ')})`);
  const prof = await p.locator('.route-card').innerText();
  check(/2\.8\d km/.test(prof), 'le profil 2D suit la même position');
  const climb = await p.locator('.world-canvas').screenshot();
  check(!climb.equals(shot2), 'la vue change dans la montée');

  // Descente (km 4,5 : −3,25 %)
  await p.evaluate(() => window.__bikecakeTeleport(4500));
  await p.waitForTimeout(1500);
  check((await lastSim()) === -3, `descente : ${await hudGrade()} % affichés, ${await lastSim()} % envoyés`);

  // Vue de jeu : la 3D occupe tout l'écran ; le menu de la sortie se ferme ; vitesses à l'écran
  await p.getByRole('button', { name: 'Menu de la sortie' }).click();
  await p.waitForTimeout(400);
  check(!(await p.locator('.ride-panel').isVisible()), 'menu de la sortie fermé : il ne reste que la route et le tableau de bord');
  const box = await p.locator('.world').boundingBox();
  check(box.width >= 1170 && box.height >= 810, 'vue de jeu : la 3D occupe tout l’écran');
  const hudTxt = await p.locator('.hud').innerText();
  check(/W/.test(hudTxt) && /km\/h/.test(hudTxt) && /%/.test(hudTxt) && /\d:\d\d/.test(hudTxt), 'tableau de bord : puissance, vitesse, pente, distance et temps');
  check(await p.locator('.ov-profile').isVisible(), 'tableau de bord : profil de la route et position');
  await p.locator('.world-gears').getByRole('button', { name: 'Vitesse plus dure' }).tap();
  await p.locator('.world-gears').getByRole('button', { name: 'Vitesse plus dure' }).tap();
  await p.waitForTimeout(800);
  check((await lastSim()) === -1 && /14/.test(await p.locator('.gear-now').innerText()), 'vitesses à l’écran : 2 × « + » → vitesse 14, pente envoyée −3 + 2 = −1 %');
  // Vues de caméra : chaque vue change l'image
  const viewBtn = p.locator('.view-btn');
  check(/Poursuite/.test(await viewBtn.innerText()), 'vue par défaut : Poursuite');
  const shots = [await p.locator('.world-canvas').screenshot()];
  const labels = [];
  for (let i = 0; i < 5; i++) {
    await viewBtn.click();
    await p.waitForTimeout(900);
    labels.push((await viewBtn.innerText()).replace(/^\W+/, '').trim());
    shots.push(await p.locator('.world-canvas').screenshot());
  }
  check(labels.join(',') === 'De côté,De face,Première personne,Vue du ciel,Cinéma', `le bouton fait le tour des vues (${labels.join(', ')})`);
  check(new Set(shots.map((x) => x.toString('base64'))).size === shots.length, 'chaque vue donne une image différente');
  await p.keyboard.press('v');
  await p.waitForTimeout(300);
  check(/Poursuite/.test(await viewBtn.innerText()), 'touche V : vue suivante (retour à Poursuite)');
  await p.keyboard.press('v');
  await p.waitForTimeout(300);
  check(await p.evaluate(() => localStorage.getItem('bikecake.view.v1')) === 'side', 'la vue choisie est retenue pour la prochaine fois');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(300);
  check(await p.locator('.ride-panel').isVisible(), 'touche Échap : le menu de la sortie s’ouvre');

  // Libre : on reste sur la route en 3D (seule la pente n'est plus envoyée au trainer), sans fuite d'erreur
  await p.getByRole('tab', { name: 'Libre' }).click();
  await p.waitForTimeout(500);
  check((await p.locator('.world').count()) === 1, 'en mode Libre, la 3D reste affichée');
  // Contexte graphique perdu (iOS, mémoire ou veille) : la 3D repart toute seule, sur une nouvelle toile
  await p.evaluate(() => { const c = document.querySelector('.world-canvas'); window.__old = c; c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(); });
  await p.waitForTimeout(300);
  check(/repart/.test(await p.locator('.world .world-msg').innerText().catch(() => '')), 'contexte graphique perdu : « La 3D repart… »');
  await p.waitForFunction(() => !document.querySelector('.world .world-msg'), null, { timeout: 90_000 }).catch(() => {});
  check(await p.evaluate(() => document.querySelector('.world-canvas') !== window.__old && !document.querySelector('.world .world-msg')), 'contexte graphique perdu : la 3D est reconstruite');
  check(errors.length === 0, `aucune erreur JavaScript ${errors.join(' ')}`);
  if (process.argv[2]) await p.screenshot({ path: `${process.argv[2]}/world-e2e.png` });
  await b.close();
})();
