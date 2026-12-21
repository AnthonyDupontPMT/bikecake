// L'app se comporte comme une app sur chaque format : navigation toujours visible, grosses cibles,
// pas de débordement, écrans qui s'enchaînent tout seuls. Lancer `npm run dev` puis `node e2e/app-ux.cjs`.
const { chromium, devices } = require('playwright');
const { fake } = require('./bluefy-quirks.cjs');
const { nav, endRide, passLoading } = require('./nav.cjs');
// Écran attendu après chaque étape de navigation (voir e2e/nav.cjs)
const SHOWN = { Balade: 'Départ', 'Monde libre': 'Entraînement', 'Salon privé': 'Balade' };

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [app] ${label}`); if (!cond) process.exitCode = 1; };

const FORMATS = [
  ['iPhone SE', devices['iPhone SE'], 'haut'],
  ['iPhone 14', devices['iPhone 14'], 'haut'],
  ['iPad portrait', devices['iPad (gen 7)'], 'haut'],
  ['iPad paysage', devices['iPad (gen 7) landscape'], 'côté'],
  ['ordinateur', { viewport: { width: 1440, height: 900 } }, 'côté'],
];

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const [name, dev, where] of FORMATS) {
    const ctx = await b.newContext({ ...dev });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.addInitScript(fake, 'normal');
    await p.goto(URL0);
    const vp = p.viewportSize();
    const items = p.locator('.navbar .nav-item');
    const boxes = await Promise.all((await items.all()).map((i) => i.boundingBox()));
    const navBox = await p.locator('.navbar').boundingBox();
    const placed = where === 'haut' ? navBox.y < 140 && navBox.width >= vp.width - 1 : navBox.x === 0 && navBox.height >= vp.height - 1;
    check(boxes.length === 3 && placed, `${name} : menu en ${where === 'haut' ? 'onglets en haut (pas de barre en bas)' : 'rail à gauche'}, 3 entrées (pas de « Rouler » : on y arrive en lançant une sortie)`);
    check(await p.locator('.screen[aria-label="Accueil"]').isVisible() && (await p.locator('.screen[aria-label="Accueil"] .mode-tile').count()) === 3, `${name} : l’app s’ouvre sur l’accueil : Solo, Monde libre, Salon privé`);
    check(boxes.every((bx) => bx.height >= 44 && bx.width >= 44), `${name} : cibles tactiles ≥ 44 px (${Math.round(Math.min(...boxes.map((x) => x.height)))} px)`);

    // Pas de débordement horizontal, sur chaque écran
    let overflow = [];
    for (const sc of ['Accueil', 'Rouler', 'Solo', 'Balade', 'Entraînement', 'Course', 'Monde libre', 'Salon privé', 'Garage', 'Profil']) {
      await nav(p, sc);
      const w = await p.evaluate(() => document.documentElement.scrollWidth);
      if (w > vp.width + 1) overflow.push(`${sc} ${w}px`);
      check(await p.locator(`.screen[aria-label="${SHOWN[sc] ?? sc}"]`).isVisible(), `${name} : écran « ${SHOWN[sc] ?? sc} » affiché (${sc})`);
    }
    check(overflow.length === 0, `${name} : aucun débordement horizontal ${overflow.join(', ')}`);
    if (name === 'ordinateur') {
      // Panneaux fixes : l'Équipement reste en place quand on fait défiler l'accueil
      await nav(p, 'Accueil');
      const e1 = await p.locator('.equip').boundingBox();
      await p.evaluate(() => window.scrollTo(0, 400));
      await p.waitForTimeout(200);
      const e2 = await p.locator('.equip').boundingBox();
      check(e1 && e2 && e1.x > vp.width / 2 && Math.abs(e1.y - e2.y) < 2, `${name} : le panneau Équipement reste fixe à droite`);
      await p.evaluate(() => window.scrollTo(0, 0));
    }

    // Rouler : vue de jeu (3D plein écran), menu de la sortie par-dessus
    await nav(p, 'Rouler');
    await p.getByRole('button', { name: 'Mode démo' }).click();
    await p.waitForFunction(() => !document.querySelector('.world-msg'), null, { timeout: 60_000 }).catch(() => {});
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(400);
    const world = await p.locator('.world').boundingBox();
    check(world && world.y < vp.height * 0.6 && world.height >= 200, `${name} : la 3D est en haut de l’écran Rouler (${Math.round(world?.height ?? 0)} px de haut)`);
    check(world && world.width >= vp.width - 1 && world.height >= vp.height - 1, `${name} : vue de jeu, la 3D occupe tout l’écran`);
    check(await p.locator('.ride-panel').getByRole('button', { name: '‹ Accueil' }).isVisible(), `${name} : le menu de la sortie ramène à l’accueil (la sortie continue)`);
    const pb = await p.locator('.ride-panel').boundingBox();
    check(pb && pb.width <= vp.width + 1, `${name} : le menu de la sortie tient dans l’écran`);

    // Enchaînements automatiques : séance → Rouler ; fin de sortie → Moi
    await nav(p, 'Séances');
    await p.locator('.wo-list li', { hasText: 'Récupération active' }).getByRole('button', { name: 'Lancer' }).click();
    const wl = await p.locator('.world-loading').boundingBox().catch(() => null);
    check(wl && wl.width <= vp.width + 1, `${name} : écran de chargement du monde à la taille de l’écran`);
    await passLoading(p, 120_000, { menu: false });
    await p.waitForTimeout(800);
    check((await p.locator('.nav-item.active').innerText()).includes('En selle') && await p.locator('.ov-workout').isVisible() && !(await p.locator('.ride-panel').isVisible()), `${name} : lancer une séance amène sur Rouler (« En selle ») : la route et la séance au tableau de bord, menu fermé`);
    await p.waitForTimeout(13_000); // une sortie est enregistrée à partir de 10 s
    await endRide(p, { keepFinish: true });
    const fb = await p.locator('.finish').boundingBox().catch(() => null);
    check(fb && fb.width <= vp.width + 1 && /XP/.test(await p.locator('.finish').innerText()), `${name} : fin de sortie → écran de fin (XP) à la taille de l’écran`);
    await p.locator('.finish').getByRole('button', { name: 'Voir mes sorties' }).click();
    await p.waitForTimeout(500);
    check((await p.locator('.nav-item.active').innerText()).includes('Profil') && await p.locator('.rides .summary').isVisible(), `${name} : « Voir mes sorties » → Profil avec le bilan`);
    check(errors.length === 0, `${name} : aucune erreur JavaScript ${errors.join(' ')}`);
    await ctx.close();
  }
  await b.close();
})();
