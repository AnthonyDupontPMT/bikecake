// Phase 6 de bout en bout : deux iPad (faux D100) roulent ensemble via le vrai Worker et sa salle
// Durable Object en local. Lancer `npm run dev:worker` et `npm run dev`, puis `node e2e/online.cjs [dossier]`.
const { nav, waitConnected } = require('./nav.cjs');
const { chromium } = require('playwright');
const { fake, IPAD_UA } = require('./bluefy-quirks.cjs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [en ligne] ${label}`); if (!cond) process.exitCode = 1; };

async function rider(b, name, color, url = URL0) {
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, userAgent: IPAD_UA, hasTouch: true });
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
  return p;
}

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const A = await rider(b, 'Anthony', '#ff5d8f');
  // A crée une sortie de groupe
  await A.getByRole('button', { name: 'Créer une sortie de groupe' }).click();
  await A.waitForTimeout(1500);
  const aCard = A.locator('.online');
  check(/En ligne/.test(await aCard.locator('.state').innerText()), 'A : connecté à la salle (Worker + Durable Object locaux)');
  const code = (await aCard.locator('b.num').first().innerText()).trim();
  const link = await aCard.locator('code.share').innerText();
  check(/^[A-Z0-9]{5}$/.test(code) && link.endsWith(`?groupe=${code}`), `code de groupe ${code} et lien d’invitation`);

  // B ouvre le lien d'invitation
  const B = await rider(b, 'Léa', '#4fd1a5', `${URL0}?groupe=${code}`);
  check((await B.locator('input[aria-label="Code de groupe"]').inputValue()) === code, 'B : le lien pré-remplit le code');
  await B.getByRole('button', { name: 'Rejoindre' }).click();
  await B.waitForTimeout(2500);
  const bList = await B.locator('.riders').innerText();
  const aList = await A.locator('.riders').innerText();
  check(/Anthony/.test(bList) && /Léa/.test(aList), 'chacun voit l’autre dans la liste');
  check((await A.locator('.quests .done').allTextContents()).join(' ').includes('Peloton'), 'quête « Peloton »');

  // Positions : A à 2000 m, B 5 m derrière → B dans la roue de A
  await A.waitForFunction(() => !document.querySelector('.world-msg'), null, { timeout: 60_000 }).catch(() => {});
  await B.waitForFunction(() => !document.querySelector('.world-msg'), null, { timeout: 60_000 }).catch(() => {});
  await Promise.all([A.evaluate(() => window.__bikecakeTeleport(2000)), B.evaluate(() => window.__bikecakeTeleport(1995))]);
  await B.waitForTimeout(2000);
  const hudB = await B.locator('.hud').innerText();
  check(/Dans la roue de Anthony · −\d+ % d’air/.test(hudB), `B : aspiration affichée (« ${(hudB.match(/Dans la roue[^\n]*/) || [''])[0]} »)`);
  const gapText = await B.locator('.riders').innerText();
  check(/Anthony\s*\n?\s*\d+ m devant/.test(gapText), `B : écart affiché (${(gapText.match(/\d+ m devant/) || ['?'])[0]})`);
  check(!/Dans la roue/.test(await A.locator('.hud').innerText()), 'A (devant) ne profite pas de l’aspiration');

  // Même départ (2000 m / 1994 m, 9 m/s) et même puissance : B, abrité, accélère plus que A
  const speeds = async () => Promise.all([A, B].map(async (p) => parseFloat((await p.locator('.hud-row').first().innerText()).match(/([\d.]+)\s*km\/h/)[1])));
  await Promise.all([A.evaluate(() => window.__bikecakeTeleport(2000, 9)), B.evaluate(() => window.__bikecakeTeleport(1994, 9))]);
  await B.waitForTimeout(2500);
  const [va, vb] = await speeds();
  check(vb > va, `à puissance égale, B abrité roule plus vite (${vb} km/h contre ${va} km/h)`);

  // A voit B en 3D (capture) : la scène change quand B est juste derrière
  if (process.argv[2]) {
    await A.locator('.world').screenshot({ path: `${process.argv[2]}/online-A.png` });
    await B.locator('.world').screenshot({ path: `${process.argv[2]}/online-B.png` });
  }

  // Un troisième sur une autre route ne peut pas rejoindre ce groupe
  const C = await rider(b, 'Max', '#6cb8ff');
  await nav(C, 'Routes');
  await C.locator('.routes li', { hasText: 'Col du Belvédère' }).getByRole('button', { name: 'Choisir' }).click();
  await nav(C, 'En ligne');
  await C.locator('input[aria-label="Code de groupe"]').fill(code);
  await C.getByRole('button', { name: 'Rejoindre' }).click();
  await C.waitForTimeout(2000);
  check(/autre route \(fraisier\)/.test(await C.locator('.online').innerText()), 'autre route : refus clair (« roule sur une autre route »)');
  check(!/Max/.test(await A.locator('.riders').innerText()), 'le refusé n’apparaît pas chez les autres');

  // Départ de A : B le voit partir
  await A.getByRole('button', { name: 'Quitter' }).click();
  await B.waitForTimeout(1500);
  check(!/Anthony/.test(await B.locator('.riders').innerText()) && !/Dans la roue/.test(await B.locator('.hud').innerText()), 'A quitte : il disparaît chez B, plus d’aspiration');

  // Route ouverte : deux cyclistes sur la même route se retrouvent sans code
  await B.getByRole('button', { name: 'Quitter' }).click();
  await nav(A, 'Monde libre');
  await nav(B, 'Monde libre');
  await A.getByRole('button', { name: /Rejoindre le monde libre sur/ }).click();
  await B.getByRole('button', { name: /Rejoindre le monde libre sur/ }).click();
  await B.waitForTimeout(2500);
  check(/Anthony/.test(await B.locator('.riders').innerText()), 'monde libre : on se retrouve sans code');

  const errs = [...A.errors, ...B.errors, ...C.errors];
  check(errs.length === 0, `aucune erreur JavaScript ${errs.join(' ')}`);
  await b.close();
})();
