// Qualité « Photo » : textures photo CC0 et arbres-imposteurs chargés, aucune erreur, repli vers « Belle »
// si la 3D rame (rendu logiciel ici). Lancer `npm run dev` puis `node e2e/photo.cjs`.
const { chromium } = require('playwright');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [photo] ${label}`); if (!cond) process.exitCode = 1; };

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 760 } });
  await ctx.addInitScript(() => localStorage.setItem('bikecake.quality.v1', 'photo'));
  const p = await ctx.newPage();
  const errors = [];
  const webp = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('response', (r) => { if (/\.webp(\?|$)/.test(r.url())) webp.push([r.url().split('/').pop().split('?')[0], r.status()]); });
  await p.goto(`${URL0}?vitrine&nofallback`);
  await p.waitForFunction(() => !document.querySelector('.vitrine .world-msg'), null, { timeout: 90_000 }).catch(() => {});
  await p.waitForTimeout(2500);
  const names = webp.map((w) => w[0]).join(' ');
  check(webp.length >= 10 && webp.every((w) => w[1] === 200), `textures photo et atlas des arbres chargés (${webp.length} fichiers)`);
  check(/trees_atlas/.test(names) && /grass_diff/.test(names) && /asphalt_diff/.test(names), 'herbe, asphalte et arbres présents');
  check(await p.evaluate(() => performance.getEntriesByType('resource').some((e) => /cyclist[-\w]*\.glb/.test(e.name))), 'cycliste humain (MakeHuman) chargé');
  const status = await p.evaluate(() => window.__bikecake3d);
  check(status && status.calls > 50 && status.triangles < 600000, `scène dessinée (${status?.calls} appels, ${status?.triangles} triangles)`);
  const s1 = await p.locator('.vitrine .world-canvas').screenshot();
  check(s1.length > 30_000, 'la vue n’est pas vide');
  check(errors.length === 0, `aucune erreur JavaScript ${errors.join(' ')}`);
  await ctx.close();

  // Sans ?nofallback : en rendu logiciel (lent), Photo descend en Belle et le dit
  const ctx2 = await b.newContext({ viewport: { width: 1280, height: 760 } });
  await ctx2.addInitScript(() => localStorage.setItem('bikecake.quality.v1', 'photo'));
  const q = await ctx2.newPage();
  await q.goto(`${URL0}?vitrine`);
  await q.waitForFunction(() => !document.querySelector('.vitrine .world-msg'), null, { timeout: 90_000 }).catch(() => {});
  const fell = await q.locator('.world-note').filter({ hasText: 'Qualité belle activée' }).waitFor({ timeout: 25_000 }).then(() => true, () => false);
  const fps = parseInt(await q.locator('.fps').innerText().catch(() => '0'), 10);
  check(fell || fps >= 24, `trop lent (${fps} i/s) : repli automatique de Photo vers Belle, signalé`);
  await ctx2.close();
  await b.close();
})();
