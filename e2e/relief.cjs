// Relief réel des routes GPX : tuiles d'altitude demandées pour la zone de la route seulement, terrain bâti
// dessus ; hors ligne (tuiles inaccessibles), relief inventé sans erreur. Les tuiles sont servies par le test
// (une vraie tuile Terrarium de l'Oisans, e2e/fixtures). Lancer `npm run dev` puis `node e2e/relief.cjs`.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { nav, passLoading } = require('./nav.cjs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const TILE = fs.readFileSync(path.join(__dirname, 'fixtures/terrarium-tile.png'));
const GPX = path.join(__dirname, 'fixtures/alpe-test.gpx');
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [relief] ${label}`); if (!cond) process.exitCode = 1; };

async function ride(b, online) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => { localStorage.setItem('bikecake.onboarded.v1', '1'); localStorage.setItem('bikecake.quality.v1', 'low'); });
  const asked = [];
  await ctx.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (r) => {
    asked.push(r.request().url().split('terrarium/')[1]);
    return online ? r.fulfill({ status: 200, contentType: 'image/png', body: TILE, headers: { 'Access-Control-Allow-Origin': '*' } }) : r.abort('internetdisconnected');
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL0);
  await p.getByRole('button', { name: 'Mode démo' }).first().click();
  await nav(p, 'Routes');
  await p.locator('input[aria-label="Fichier GPX"]').setInputFiles(GPX);
  await p.waitForTimeout(800);
  await p.locator('li', { hasText: 'Alpe test' }).getByRole('button', { name: /Partir d’ici/ }).click();
  await passLoading(p);
  await p.waitForFunction(() => window.__bikecake3d?.relief, null, { timeout: 60_000 }).catch(() => {});
  await p.evaluate(() => window.__bikecakeTeleport(3000));
  await p.waitForTimeout(1500);
  const info = await p.evaluate(() => window.__bikecake3d);
  const shot = await p.locator('.world-canvas').screenshot();
  await ctx.close();
  return { asked, info, errors, shot };
}

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const on = await ride(b, true);
  const zooms = new Set(on.asked.map((u) => u.split('/')[0]));
  check(on.asked.length >= 1 && on.asked.length <= 16, `tuiles d'altitude demandées pour la zone de la route seulement (${on.asked.length}, zoom ${[...zooms].join(',')})`);
  check(on.asked.every((u) => /^1[0-3]\/42\d\d\/29\d\d\.png$/.test(u)), `uniquement autour de l'Oisans (${on.asked.slice(0, 3).join(' ')}…)`);
  check(on.info?.relief === 'réel', 'terrain bâti sur le relief réel');
  check(on.shot.length > 20_000 && on.errors.length === 0, `3D affichée, aucune erreur ${on.errors.join(' ')}`);

  const off = await ride(b, false);
  check(off.info?.relief === 'inventé', 'hors ligne : relief inventé à la place, la route se roule quand même');
  check(off.errors.length === 0 && off.shot.length > 20_000, `hors ligne : 3D affichée, aucune erreur ${off.errors.join(' ')}`);
  await b.close();
})();
