// Téléphone capteur : un « téléphone » (accéléromètre simulé, 80 tr/min) relié par code à l'écran de la sortie ;
// l'écran reçoit la cadence, roule avec une puissance estimée (affichée comme telle).
// Lancer `npm run dev` et `npm run dev:worker:test`, puis `node e2e/phone-sensor.cjs`.
const { chromium, devices } = require('playwright');
const { fake } = require('./bluefy-quirks.cjs');
const { enterRide } = require('./nav.cjs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [capteur] ${label}`); if (!cond) process.exitCode = 1; };

/** Accéléromètre d'un téléphone sur la cuisse qui pédale à `rpm` (la gravité oscille à chaque tour). */
const fakeMotion = (rpm) => {
  window.DeviceMotionEvent.requestPermission = async () => 'granted';
  window.__rpm = rpm;
  const t0 = performance.now();
  setInterval(() => {
    const t = performance.now() - t0;
    const a = window.__rpm ? 0.6 * Math.sin((2 * Math.PI * window.__rpm * t) / 60000) : 0;
    const n = () => (Math.random() - 0.5) * 0.6;
    window.dispatchEvent(new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x: 9.81 * Math.sin(a) + n(), y: 9.81 * Math.cos(a) + n(), z: n() }, interval: 16 }));
  }, 16);
};

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errors = [];

  // L'écran de la sortie (iPad / ordi), sans trainer : « Téléphone comme capteur »
  const D = await b.newPage({ viewport: { width: 1180, height: 820 } });
  D.on('pageerror', (e) => errors.push(e.message));
  await D.addInitScript(fake, 'normal');
  await D.goto(URL0);
  await D.waitForTimeout(800);
  await D.locator('.equip').getByRole('button', { name: 'Téléphone comme capteur' }).click();
  const dlg = D.getByRole('dialog', { name: 'Téléphone comme capteur' });
  check(await dlg.isVisible() && /estimée/.test(await dlg.innerText()), 'écran : la fenêtre explique le capteur et la puissance estimée');
  const code = (await dlg.locator('.link-code').first().innerText()).trim();
  check(/^[A-HJ-NP-Z2-9]{6}$/.test(code), `écran : code de liaison affiché (${code})`);
  await dlg.getByRole('button', { name: 'Attendre le téléphone' }).click();
  await D.waitForTimeout(800);
  check(/En attente du téléphone/.test(await dlg.innerText()), 'écran : en attente du téléphone');

  // Le téléphone : ?capteur=CODE, « Démarrer le capteur », il pédale
  const ctx = await b.newContext({ ...devices['iPhone 14'] });
  const P = await ctx.newPage();
  P.on('pageerror', (e) => errors.push(e.message));
  await P.addInitScript(fake, 'normal');
  await P.addInitScript(fakeMotion, 80);
  await P.goto(`${URL0}?capteur=${code}`);
  await P.waitForTimeout(600);
  check((await P.locator('#ps-code').inputValue()) === code, 'téléphone : le code de l’adresse est prérempli');
  await P.getByRole('button', { name: 'Démarrer le capteur' }).click();
  await P.waitForFunction(() => Number(document.querySelector('.ps-rpm b')?.textContent) > 0, null, { timeout: 20_000 }).catch(() => {});
  const prpm = Number(await P.locator('.ps-rpm b').innerText());
  check(Math.abs(prpm - 80) <= 4, `téléphone : cadence mesurée (${prpm} tr/min pour 80)`);
  check(/Relié/.test(await P.locator('.ps-state').innerText()), 'téléphone : relié à l’écran');

  await D.waitForTimeout(2500);
  const dtext = await dlg.innerText();
  const drpm = Number(dtext.match(/(\d+)\s*tr\/min/)?.[1] ?? 0);
  check(/Téléphone relié/.test(dtext) && Math.abs(drpm - 80) <= 6, `écran : téléphone relié, cadence reçue (${drpm} tr/min)`);
  await dlg.getByRole('button', { name: 'C’est parti' }).click();
  check(/puissance estimée/.test(await D.locator('.equip').innerText()), 'écran : la carte du trainer indique « puissance estimée »');

  // Une sortie : la puissance s'affiche avec « ≈ … estimée »
  await enterRide(D);
  await D.waitForTimeout(3000);
  const hud = await D.locator('.hud-main').innerText();
  const w = Number(hud.match(/(\d+)/)?.[1] ?? 0);
  check(/≈/.test(hud) && /estimée/.test(hud) && w > 60 && w < 200, `en sortie : puissance estimée affichée (${hud.replace(/\s+/g, ' ')})`);

  // Le téléphone s'arrête de pédaler : la cadence retombe à 0
  await P.evaluate(() => { window.__rpm = 0; });
  await D.waitForTimeout(10_000);
  const w2 = Number((await D.locator('.hud-main').innerText()).match(/(\d+)/)?.[1] ?? -1);
  check(w2 === 0, `arrêt du pédalage : puissance estimée à 0 (${w2})`);

  // Un jeton invalide est refusé
  const st = await D.evaluate(async () => (await fetch('/api/sensor?role=display&token=faux')).status);
  check(st === 401, `lien par compte : jeton invalide refusé (${st})`);
  const st2 = await D.evaluate(async () => (await fetch('/api/sensor?role=display&code=abc')).status);
  check(st2 === 400, `lien par code : code mal formé refusé (${st2})`);

  check(errors.length === 0, `aucune erreur JavaScript ${errors.join(' ')}`);
  await b.close();
})();
