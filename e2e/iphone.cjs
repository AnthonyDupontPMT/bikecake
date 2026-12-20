// iPhone : la 3D est trouvable et visible ; version et état de la 3D lisibles ; message clair sans WebGL 2.
// Lancer `npm run dev` puis `node e2e/iphone.cjs [dossier]`.
const { nav } = require('./nav.cjs');
const { chromium, devices } = require('playwright');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [iphone] ${label}`); if (!cond) process.exitCode = 1; };

async function phone(b, gl = 'ok') {
  const ctx = await b.newContext({ ...devices['iPhone 14'] });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.addInitScript((mode) => {
    localStorage.setItem('bikecake.onboarded.v1', '1');
    if (mode === 'ok') return;
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      if (type === 'webgl2') return null;
      if (mode === 'none' && (type === 'webgl' || type === 'experimental-webgl')) return null;
      return orig.call(this, type, ...rest);
    };
  }, gl);
  await p.goto(URL0);
  await p.getByRole('button', { name: 'Mode démo' }).click();
  await p.waitForTimeout(800);
  return p;
}

const settingsText = async (p) => {
  await p.getByRole('button', { name: 'Réglages' }).click();
  const t = await p.locator('.about').innerText();
  await p.getByRole('dialog', { name: 'Réglages' }).getByRole('button', { name: 'Fermer' }).click();
  return t;
};

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  // iPhone avec WebGL 2 (l'app s'ouvre en Parcours ; on passe en Libre pour voir la carte « Vue 3D »)
  const p = await phone(b);
  await nav(p, 'Rouler');
  await p.getByRole('tab', { name: 'Libre' }).click();
  await p.waitForTimeout(300);
  const hint = p.locator('.world-hint');
  const hb = await hint.boundingBox();
  check(await hint.isVisible() && hb.y < 900, 'hors Parcours : une carte « Vue 3D » explique où la trouver, près du haut');
  await hint.getByRole('button', { name: 'Passer en Parcours' }).click();
  await p.waitForFunction(() => !document.querySelector('.world-msg'), null, { timeout: 60_000 }).catch(() => {});
  await p.waitForTimeout(2500);
  const box = await p.locator('.world').boundingBox();
  check(box && box.y >= -5 && box.y + box.height <= p.viewportSize().height + 5, 'un toucher : mode Parcours, la 3D est à l’écran');
  check(/Parcours/.test(await p.locator('.control .tab.active').innerText()), 'l’onglet Parcours est bien choisi');
  const about = await settingsText(p);
  check(/0\.1\.0 · \w+ · \d{4}-\d\d-\d\d \d\d:\d\d UTC/.test(about), `version affichée (« ${(about.match(/0\.1\.0[^\n]*/) || [''])[0]} »)`);
  check(/WebGL 2 disponible · 3D affichée/.test(about), `état de la 3D lisible (« ${(about.match(/WebGL[^\n]*/) || [''])[0].slice(0, 70)} »)`);
  if (process.argv[2]) await p.screenshot({ path: `${process.argv[2]}/iphone-ok.png` });

  // iPhone ancien : WebGL 1 seulement
  const q = await phone(b, 'webgl1');
  await q.waitForTimeout(800);
  const msg = await q.locator('.world-msg').innerText().catch(() => '');
  check(/demande WebGL 2.*iOS 15/.test(msg), `WebGL 1 seulement : message clair (« ${msg.slice(0, 60)}… »)`);
  check(/WebGL 2 absent \(WebGL 1 seulement\) · 3D erreur/.test(await settingsText(q)), 'Réglages : « WebGL 2 absent … 3D erreur »');

  // Sans WebGL du tout
  const r = await phone(b, 'none');
  await r.waitForTimeout(800);
  check(/n’a pas WebGL/.test(await r.locator('.world-msg').innerText().catch(() => '')), 'sans WebGL : message clair');
  check(/Démarrer la sortie/.test(await r.locator('.ride').innerText()), 'le reste de l’app fonctionne');

  const errs = [...p.errors, ...q.errors, ...r.errors];
  check(errs.length === 0, `aucune erreur JavaScript ${errs.join(' ')}`);
  await b.close();
})();
