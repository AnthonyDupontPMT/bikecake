// L'app se comporte comme une app sur chaque format : navigation toujours visible, grosses cibles,
// pas de débordement, écrans qui s'enchaînent tout seuls. Lancer `npm run dev` puis `node e2e/app-ux.cjs`.
const { chromium, devices } = require('playwright');
const { fake } = require('./bluefy-quirks.cjs');
const { nav } = require('./nav.cjs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [app] ${label}`); if (!cond) process.exitCode = 1; };

const FORMATS = [
  ['iPhone SE', devices['iPhone SE'], 'bas'],
  ['iPhone 14', devices['iPhone 14'], 'bas'],
  ['iPad portrait', devices['iPad (gen 7)'], 'bas'],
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
    const placed = where === 'bas' ? navBox.y + navBox.height >= vp.height - 1 && navBox.width >= vp.width - 1 : navBox.x === 0 && navBox.height >= vp.height - 1;
    check(boxes.length === 5 && placed, `${name} : navigation en ${where === 'bas' ? 'barre du bas' : 'rail à gauche'}, 5 écrans`);
    check(boxes.every((bx) => bx.height >= 44 && bx.width >= 44), `${name} : cibles tactiles ≥ 44 px (${Math.round(Math.min(...boxes.map((x) => x.height)))} px)`);

    // Pas de débordement horizontal, sur chaque écran
    let overflow = [];
    for (const sc of ['Rouler', 'Routes', 'Séances', 'Courses', 'Moi']) {
      await nav(p, sc);
      const w = await p.evaluate(() => document.documentElement.scrollWidth);
      if (w > vp.width + 1) overflow.push(`${sc} ${w}px`);
      check(await p.locator(`.screen[aria-label="${sc}"]`).isVisible(), `${name} : écran « ${sc} » affiché`);
    }
    check(overflow.length === 0, `${name} : aucun débordement horizontal ${overflow.join(', ')}`);

    // Rouler : la 3D d'abord, la navigation reste visible en défilant
    await nav(p, 'Rouler');
    await p.getByRole('button', { name: 'Mode démo' }).click();
    await p.waitForFunction(() => !document.querySelector('.world-msg'), null, { timeout: 60_000 }).catch(() => {});
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(400);
    const world = await p.locator('.world').boundingBox();
    check(world && world.y < vp.height * 0.6 && world.height >= 200, `${name} : la 3D est en haut de l’écran Rouler (${Math.round(world?.height ?? 0)} px de haut)`);
    await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await p.waitForTimeout(300);
    check(await p.locator('.navbar').isVisible(), `${name} : la navigation reste visible en bas de page`);

    // Enchaînements automatiques : séance → Rouler ; fin de sortie → Moi
    await nav(p, 'Séances');
    await p.locator('.wo-list li', { hasText: 'Pain perdu' }).getByRole('button', { name: 'Lancer' }).click();
    await p.waitForTimeout(800);
    check((await p.locator('.nav-item.active').innerText()).includes('Rouler') && await p.locator('.workout.playing').isVisible(), `${name} : lancer une séance amène sur Rouler, séance visible`);
    await p.waitForTimeout(13_000); // une sortie est enregistrée à partir de 10 s
    await p.locator('.ride').getByRole('button', { name: 'Terminer' }).click();
    await p.waitForTimeout(800);
    check((await p.locator('.nav-item.active').innerText()).includes('Moi') && await p.locator('.rides .summary').isVisible(), `${name} : fin de sortie → écran Moi avec le bilan`);
    check(errors.length === 0, `${name} : aucune erreur JavaScript ${errors.join(' ')}`);
    await ctx.close();
  }
  await b.close();
})();
