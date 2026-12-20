// Salon d'une sortie de groupe : deux iPad (faux D100) dans la même salle (vrai Worker local) ;
// l'un lance « Partir ensemble », tout le monde est retenu sur la ligne puis part et enregistre au même moment.
// Lancer `npm run dev:worker:test` et `npm run dev`, puis `node e2e/lobby.cjs`.
const { nav, waitConnected } = require('./nav.cjs');
const { chromium } = require('playwright');
const { fake, IPAD_UA } = require('./bluefy-quirks.cjs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [salon] ${label}`); if (!cond) process.exitCode = 1; };

async function rider(b, name, url = URL0) {
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, userAgent: IPAD_UA, hasTouch: true });
  await ctx.addInitScript(() => localStorage.setItem('bikecake.quality.v1', 'low'));
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.addInitScript(fake, 'normal');
  await p.goto(url);
  await p.getByRole('button', { name: 'Rechercher le trainer' }).click();
  await waitConnected(p);
  await nav(p, 'En ligne');
  await p.locator('#pseudo').fill(name);
  await p.locator('#pseudo').blur();
  return p;
}
const km = async (p) => parseFloat((await p.locator('.hud-row').first().innerText()).match(/([\d.]+)\s*km(?!\/)/)[1]);

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const A = await rider(b, 'Anthony');
  await A.getByRole('button', { name: 'Créer une sortie de groupe' }).click();
  await A.waitForTimeout(1500);
  const code = (await A.locator('.online b.num').first().innerText()).trim();
  const B = await rider(b, 'Robot Éclair', `${URL0}?groupe=${code}`);
  await B.getByRole('button', { name: 'Rejoindre' }).click();
  await B.waitForTimeout(2000);
  check(/Salon · 2 cyclistes/i.test(await A.locator('.salon').innerText()) && /Salon · 2 cyclistes/i.test(await B.locator('.salon').innerText()), 'salon : les deux cyclistes s’y voient');
  // B roule un peu en attendant (sa distance n'est pas à zéro), en ERG
  await nav(B, 'Rouler');
  await B.getByRole('tab', { name: 'ERG' }).click();
  await B.waitForTimeout(3000);
  check(/Salon · 2 cyclistes/i.test(await B.locator('.screen[aria-label="Rouler"] .salon').innerText()), 'B roule : le salon reste affiché à côté de la route');

  await A.getByRole('button', { name: 'Partir ensemble dans 15 s' }).click();
  await A.waitForTimeout(1500);
  check(/Départ dans \d+ s/.test(await B.locator('.salon').innerText().catch(() => '')) || /Départ dans/.test(await B.locator('.hud').innerText()), 'B : le départ annoncé par A s’affiche');
  check((await A.locator('.nav-item.active').innerText()).includes('En selle') && (await B.locator('.nav-item.active').innerText()).includes('En selle'), 'tout le monde est amené sur Rouler (« En selle »)');
  check(await B.getByRole('tab', { name: 'Parcours' }).getAttribute('aria-selected') === 'true', 'B repasse en Parcours (la route du groupe)');
  check(/Départ dans \d+ s/.test(await A.locator('.hud').innerText()), 'compte à rebours sur la 3D');
  await A.waitForTimeout(4000);
  const [ka, kb] = [await km(A), await km(B)];
  check(ka === 0 && kb === 0, `retenus sur la ligne pendant le compte à rebours (${ka} km, ${kb} km)`);
  await A.waitForTimeout(14_000);
  const recA = await A.locator('.ride').innerText();
  const recB = await B.locator('.ride').innerText();
  check(/Enregistrement/.test(recA) && /Enregistrement/.test(recB), 'au départ : l’enregistrement démarre pour les deux');
  const [da, db] = [await km(A), await km(B)];
  check(da > 0 && db > 0 && Math.abs(da - db) < 0.1, `partis ensemble : ${da} km et ${db} km`);
  // Physique : en sortie de groupe, même en ERG, la vitesse suit la pente de la route (ici 5 % au km 2,8)
  await B.getByRole('tab', { name: 'ERG' }).click();
  await B.evaluate(() => window.__bikecakeTeleport(2800, 8));
  await B.waitForTimeout(9000);
  const vB = parseFloat((await B.locator('.metrics').innerText()).match(/VITESSE\s+([\d.]+)/i)[1]);
  const wB = parseFloat((await B.locator('.metrics').innerText()).match(/PUISSANCE\s+(\d+)/i)[1]);
  check(vB > 5 && vB < 20, `ERG dans la montée en groupe : ${vB} km/h à ${wB} W (sur le plat, ce serait ~30 km/h)`);
  check(A.errors.length + B.errors.length === 0, `aucune erreur JavaScript ${[...A.errors, ...B.errors].join(' ')}`);
  await b.close();
})();
