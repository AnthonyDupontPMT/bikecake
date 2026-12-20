// Les mondes : routes groupées par monde dans « D'où pars-tu ? », et le décor de chaque monde construit en 3D
// (ville : immeubles, lampadaires, port ; côte : mer, palmiers, phare, voiliers ; montagne : rochers, chalets).
// Lancer `npm run dev` puis `node e2e/worlds.cjs [dossier-captures]`.
const { chromium } = require('playwright');
const { nav, passLoading } = require('./nav.cjs');
const { fake, IPAD_UA } = require('./bluefy-quirks.cjs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [mondes] ${label}`); if (!cond) process.exitCode = 1; };

const CASES = [
  { route: 'Les Quais', world: 'ville', decor: ['immeubles', 'lampadaires', 'arbres de rue', 'mer', 'bateaux'] },
  { route: 'La Corniche', world: 'cote', decor: ['mer', 'palmiers', 'phare', 'rochers', 'bateaux'] },
  { route: 'Route du Glacier', world: 'montagne', decor: ['rochers', 'chalets'] },
  { route: 'Boucle des Collines', world: 'vallon', decor: [] },
];

(async () => {
  const dir = process.argv[2];
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, userAgent: IPAD_UA, hasTouch: true });
  // qualité légère par défaut (rapide en rendu logiciel) ; QUALITE=high ou photo pour des captures
  await ctx.addInitScript((q) => localStorage.setItem('bikecake.quality.v1', q), process.env.QUALITE || 'low');
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(fake, 'normal');
  await p.goto(URL0);

  await nav(p, 'Balade');
  const groups = await p.locator('.screen[aria-label="Départ"] .world-name').allInnerTexts();
  check(['Le Vallon', 'Port-Lumière', 'Côte Sauvage', 'Hauts-Sommets'].every((w) => groups.includes(w)), `routes groupées par monde : ${groups.join(', ')}`);
  const n = await p.locator('.screen[aria-label="Départ"] .route-list li').count();
  check(n >= 8, `${n} routes au choix`);

  for (const c of CASES) {
    await nav(p, 'Balade');
    await p.locator('.screen[aria-label="Départ"] li', { hasText: c.route }).getByRole('button', { name: /Partir d’ici/ }).click();
    await passLoading(p);
    await p.waitForFunction((w) => window.__bikecake3d?.world === w, c.world, { timeout: 90_000 }).catch(() => {});
    await p.waitForTimeout(1500);
    const info = await p.evaluate(() => window.__bikecake3d);
    check(info?.world === c.world, `${c.route} : monde « ${info?.world} »`);
    const have = Object.entries(info?.decor ?? {}).filter(([, v]) => v > 0).map(([k]) => k);
    const missing = c.decor.filter((d) => !have.includes(d));
    check(missing.length === 0, `${c.route} : décor ${have.map((k) => `${k} ${info.decor[k]}`).join(', ') || '(prés et bosquets)'}${missing.length ? ` — manque ${missing.join(', ')}` : ''}`);
    const shot = await p.locator('.world-canvas').screenshot();
    check(shot.length > 20_000, `${c.route} : image 3D (${Math.round(shot.length / 1024)} Ko)`);
    if (dir) await p.screenshot({ path: `${dir}/monde-${c.world}.png` });
  }
  check(errors.length === 0, `aucune erreur JavaScript ${errors.join(' ')}`);
  await b.close();
})();
