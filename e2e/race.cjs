// Phase 7 de bout en bout : course solo contre des cyclistes virtuels (du sas aux résultats sauvegardés),
// puis course de groupe à deux via le vrai Worker local. Lancer `npm run dev:worker:test` et `npm run dev`.
// (Le Worker de test assouplit la vérification « temps impossible » : ici on avance par sauts, bien
// plus vite qu'un vrai cycliste. En production, cette vérification est toujours active.)
const { nav, waitConnected, passLoading } = require('./nav.cjs');
const { chromium } = require('playwright');
const { fake, IPAD_UA } = require('./bluefy-quirks.cjs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [course] ${label}`); if (!cond) process.exitCode = 1; };

async function rider(b, name, color, url = URL0) {
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, userAgent: IPAD_UA, hasTouch: true });
  await ctx.addInitScript(() => localStorage.setItem('bikecake.quality.v1', 'low'));
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.addInitScript(fake, 'normal');
  await p.goto(url);
  await p.getByRole('button', { name: 'Rechercher le trainer' }).click();
  await waitConnected(p);
  await p.getByRole('tab', { name: 'Parcours' }).click();
  await nav(p, 'En ligne');
  await p.locator('#pseudo').fill(name);
  await p.locator('#pseudo').blur();
  await p.getByRole('radio', { name: `Maillot ${color}` }).click();
  await p.waitForFunction(() => !document.querySelector('.world-msg'), null, { timeout: 60_000 }).catch(() => {});
  return p;
}

/** Avance par pas de `step` m (pas de téléportation géante, la course reste crédible). */
async function rideTo(p, from, to, step = 100, pause = 250) {
  for (let d = from; d <= to; d += step) {
    await p.evaluate((x) => window.__bikecakeTeleport(x), d);
    await p.waitForTimeout(pause);
  }
}

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  // ---------- Solo contre des cyclistes virtuels ----------
  const A = await rider(b, 'Anthony', '#ff5d8f');
  await nav(A, 'Course');
  const card = A.locator('.race');
  check(/Votre catégorie : /.test(await card.innerText()), 'catégorie W/kg affichée');
  await A.getByLabel('Niveau des adversaires').selectOption('C');
  await card.getByRole('button', { name: 'Prendre le départ' }).click();
  check(/7 adversaires virtuels/.test(await A.locator('.world-loading').innerText().catch(() => '')), 'chargement du monde : la course est annoncée');
  await passLoading(A);
  await A.waitForTimeout(300);
  await A.locator('.race.racing').waitFor({ timeout: 10_000 }).catch(() => {});
  const sas = await card.innerText();
  check(/Dans le sas/.test(sas) && /7 adversaires/.test(sas), `sas de départ : compte à rebours, 7 pâtissiers (${sas.replace(/\s+/g, ' ').slice(0, 80)})`);
  await A.evaluate(() => window.__bikecakeTeleport(500));
  await A.waitForTimeout(600);
  check(/Départ dans \d+ s/.test(await A.locator('.hud').innerText()) && /0\.0\d\s*km/.test(await A.locator(".hud").innerText()), 'dans le sas, on reste sur la ligne (impossible de partir avant)');
  await A.waitForTimeout(9500);
  check(/Enregistrement/.test(await A.locator('.ride').innerText()), 'au départ, l’enregistrement démarre');
  const st = await card.locator('.standings li').count();
  check(st === 8, `classement en direct : ${st} coureurs`);
  await A.waitForTimeout(3000);
  check(/\d+(er|e) \/ 8/.test(await A.locator('.hud').innerText()), 'position dans le tableau de bord 3D');
  // On roule le tour (10 km) par pas de 100 m : bien plus vite que les pâtissiers
  const said = [];
  for (let d = 200; d <= 10_100; d += 100) {
    await A.evaluate((x) => window.__bikecakeTeleport(x), d);
    await A.waitForTimeout(250);
    const al = A.locator('.hud-alert');
    const t = (await al.count()) ? await al.first().innerText({ timeout: 500 }).catch(() => '') : '';
    if (t && !said.includes(t)) said.push(t);
  }
  check(said.includes('Dernier kilomètre') && said.includes('Plus que 500 m') && said.includes('200 m · sprint !'), `annonces avant l’arrivée : ${said.join(' / ')}`);
  await A.waitForTimeout(1200);
  check(/Victoire/.test(await A.locator('.finish').innerText().catch(() => '')), 'écran de fin : « Victoire ! »');
  await A.locator('.finish').getByRole('button', { name: 'Classement complet' }).click();
  await A.waitForTimeout(300);
  const res = await A.locator('.race .summary').innerText().catch(() => '');
  const rows = await A.locator('.race table.results tbody tr').count();
  check(rows === 8 && /Anthony/.test(res), `résultats : ${rows} classés`);
  check(await A.locator('.race table.results tbody tr.me td').first().innerText() === '1', 'vous êtes 1er (plus rapide que les pâtissiers)');
  check(/virtuel/.test(res) && /\+\d+:\d\d\.\d/.test(res), 'écarts au vainqueur et cyclistes virtuels indiqués');
  const q = (await A.locator('.quests .done').allTextContents()).join(' ');
  check(/Dossard/.test(q) && /Podium/.test(q) && /Cerise sur le gâteau/.test(q), 'quêtes Dossard, Podium, Cerise sur le gâteau');
  check(/Démarrer la sortie/.test(await A.locator('.ride').innerText()) && /Course solo/.test(await A.locator('#ride-name').inputValue()), 'sortie de course enregistrée sous son nom (prête pour Strava)');
  await A.reload();
  await A.waitForTimeout(800);
  await nav(A, 'Course');
  check(/Course solo/.test(await A.locator('.race-history').innerText().catch(() => '')) && /1er \/ 8/.test(await A.locator('.race-history').innerText().catch(() => '')), 'critère du plan : course du départ à l’arrivée, résultats sauvegardés (après rechargement)');

  // ---------- Course de groupe en ligne ----------
  await A.getByRole('button', { name: 'Rechercher le trainer' }).click();
  await waitConnected(A);
  await nav(A, 'Salon privé · Course');
  await A.getByRole('button', { name: 'Créer une sortie de groupe' }).click();
  await A.waitForTimeout(1500);
  const code = (await A.locator('.online b.num').first().innerText()).trim();
  const B = await rider(b, 'Léa', '#4fd1a5', `${URL0}?groupe=${code}`);
  await B.getByRole('button', { name: 'Rejoindre' }).click();
  await B.waitForTimeout(2000);
  await A.getByLabel('Départ dans').selectOption('30');
  await A.locator('.race').getByRole('button', { name: 'Lancer' }).click();
  const tl = Date.now();
  const wlText = await A.locator('.world-loading').innerText().catch(() => '');
  await passLoading(A);
  check(/Course de groupe/.test(wlText) && Date.now() - tl < 25_000, `chargement du monde : course de groupe annoncée, partie en ${Math.round((Date.now() - tl) / 1000)} s`);
  await B.waitForTimeout(1500);
  check(/Dans le sas/.test(await A.locator('.race').innerText()) && /Dans le sas/.test(await B.locator('.race').innerText()), 'course de groupe : les deux sont dans le sas');
  const cdA = Number(await A.locator('.big-count').innerText());
  const cdB = Number(await B.locator('.big-count').innerText());
  check(Math.abs(cdA - cdB) <= 1, `départ synchronisé (${cdA} s / ${cdB} s)`);
  await A.waitForTimeout((cdA + 1) * 1000);
  check(/\/ 2/.test(await A.locator('.race-head').innerText()), 'en course : 2 coureurs au classement');
  // A va plus vite (pas de 100 m) que B (pas de 60 m)
  await Promise.all([rideTo(A, 200, 10_100, 100, 250), rideTo(B, 200, 10_100, 60, 250)]);
  await B.waitForTimeout(2500);
  for (const p of [A, B]) await p.locator('.finish').getByRole('button', { name: 'Classement complet' }).click().catch(() => {});
  await B.waitForTimeout(500);
  const resA = await A.locator('.race table.results').innerText().catch(() => '');
  const resB = await B.locator('.race table.results').innerText().catch(() => '');
  const order = (t) => [...t.matchAll(/\n(\d)\t([^\t\n]+)/g)].map((m) => `${m[1]}:${m[2].trim()}`).join(' ');
  check(/1\s+Anthony/.test(resA) && /2\s+Léa/.test(resA), `résultats serveur chez A : ${order(resA) || resA.replace(/\s+/g, ' ').slice(0, 80)}`);
  check(/1\s+Anthony/.test(resB) && /2\s+Léa/.test(resB), `mêmes résultats chez B (${resB.replace(/\s+/g, ' ').slice(0, 90)})`);
  check(/W\/kg/.test(resA) && /\b[ABCD]\b/.test(resA), 'catégories et W/kg dans les résultats');

  const errs = [...A.errors, ...B.errors];
  check(errs.length === 0, `aucune erreur JavaScript ${errs.join(' ')}`);
  if (process.argv[2]) await A.screenshot({ path: `${process.argv[2]}/race.png`, fullPage: true });
  await b.close();
})();
