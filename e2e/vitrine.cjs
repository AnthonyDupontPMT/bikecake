// Mode vitrine : se lance en un geste (adresse ?vitrine, accueil, écran Moi), sans trainer ni réglage ;
// la 3D roule, les chiffres bougent, les points forts défilent. Lancer `npm run dev` puis `node e2e/vitrine.cjs`.
const { chromium, devices } = require('playwright');
const { nav } = require('./nav.cjs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [vitrine] ${label}`); if (!cond) process.exitCode = 1; };

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  // 1. Par l'adresse, sur un iPhone neuf (aucune donnée, aucun trainer)
  const ctx = await b.newContext({ ...devices['iPhone 14'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${URL0}?vitrine`);
  const v = p.getByRole('dialog', { name: 'Vitrine BikeCake' });
  check(await v.isVisible(), 'adresse ?vitrine : la vitrine s’ouvre directement (pas d’accueil à remplir)');
  await p.waitForFunction(() => !document.querySelector('.vitrine .world-msg'), null, { timeout: 60_000 }).catch(() => {});
  await p.waitForTimeout(2500);
  const box = await p.locator('.vitrine .world').boundingBox();
  check(box.width >= 389 && box.height >= 660, 'la 3D occupe tout l’écran');
  const power1 = await p.locator('.vitrine .hud-main').innerText();
  const km1 = await p.locator('.vitrine .hud-row').innerText();
  const title1 = await p.locator('.vt-card strong').innerText();
  await p.waitForTimeout(7000);
  const km2 = await p.locator('.vitrine .hud-row').innerText();
  const title2 = await p.locator('.vt-card strong').innerText();
  check(/\d+\s*W/.test(power1) && km1 !== km2, `les chiffres bougent sans trainer (${power1.replace(/\s+/g, ' ')})`);
  check(/^2\.\d\d km$|2\.\d\d km/.test(km2), 'on roule au pied de la montée (km 2,3+)');
  check(title1 !== title2, `les points forts défilent (« ${title1} » → « ${title2} »)`);
  await p.locator('.vt-card').click();
  check(/En pause/.test(await p.locator('.vt-card').innerText()), 'toucher la carte met le défilement en pause');
  await v.getByRole('button', { name: 'Quitter' }).click();
  await p.waitForTimeout(500);
  check(!(await v.isVisible()) && /Démo/.test(await p.locator('.pill').innerText()) && await p.locator('.world').isVisible(), 'Quitter : retour à l’app, en mode démo, 3D sur Rouler');

  // 2. Depuis l'accueil
  await nav(p, 'Accueil');
  await p.getByRole('button', { name: 'Mode vitrine' }).click();
  await p.waitForTimeout(800);
  check(await v.isVisible(), 'Accueil → « Mode vitrine »');
  await v.getByRole('button', { name: 'Quitter' }).click();
  check(errors.length === 0, `aucune erreur JavaScript ${errors.join(' ')}`);
  await ctx.close();

  // 3. Depuis l'accueil, sur ordinateur ; « Essayer pour de vrai » ramène à l'accueil
  const ctx2 = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const q = await ctx2.newPage();
  await q.goto(URL0);
  const ob = q.getByRole('dialog', { name: 'Bienvenue dans BikeCake' });
  await ob.getByRole('button', { name: 'Voir la démo' }).click();
  await q.waitForTimeout(1500);
  const v2 = q.getByRole('dialog', { name: 'Vitrine BikeCake' });
  check(await v2.isVisible() && !(await ob.isVisible()), 'accueil → « Voir la démo » : vitrine');
  await v2.getByRole('button', { name: 'Essayer pour de vrai' }).click();
  await q.waitForTimeout(800);
  check(await ob.isVisible() && /Non connecté/.test(await q.locator('.pill').innerText()), '« Essayer pour de vrai » : démo arrêtée, retour à l’accueil pour se connecter');
  await ctx2.close();
  await b.close();
})();
