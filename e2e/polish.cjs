// Phase 8 de bout en bout : accueil, réglages, sauvegarde, reprise d'une séance après plantage,
// installation (PWA) et ouverture hors ligne. Lancer `npm run dev` (et `npm run build && npx vite preview --port 4173`).
const { nav, waitConnected, passLoading } = require('./nav.cjs');
const { chromium } = require('playwright');
const { fake, IPAD_UA } = require('./bluefy-quirks.cjs');
const fs = require('fs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const PREVIEW = process.env.PREVIEW_URL ?? 'http://localhost:4173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [finitions] ${label}`); if (!cond) process.exitCode = 1; };

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, userAgent: IPAD_UA, hasTouch: true, acceptDownloads: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(fake, 'onboarding');

  // ---------- Accueil ----------
  await p.goto(URL0);
  const ob = p.getByRole('dialog', { name: 'Bienvenue dans BikeCake' });
  check(await ob.isVisible(), 'premier lancement : l’accueil s’ouvre');
  await ob.getByRole('button', { name: 'Commencer' }).click();
  await p.locator('#ob-name').fill('Anthony');
  await p.locator('#ob-weight').fill('72');
  await ob.getByLabel(/Je ne connais pas ma FTP/).check();
  await ob.getByRole('button', { name: 'Continuer' }).click();
  await ob.getByRole('button', { name: 'Connecter le trainer' }).click();
  await waitConnected(p);
  await ob.getByRole('button', { name: 'À vos pédales' }).click();
  check(!(await ob.isVisible()) && /Connecté/.test(await p.locator('.device').first().innerText()), 'accueil terminé : trainer connecté depuis l’accueil');
  await p.reload();
  await p.waitForTimeout(800);
  check(!(await p.getByRole('dialog', { name: 'Bienvenue dans BikeCake' }).isVisible()), 'l’accueil ne revient pas au lancement suivant');

  // ---------- Réglages ----------
  await p.getByRole('button', { name: 'Réglages' }).click();
  const st = p.getByRole('dialog', { name: 'Réglages' });
  check((await p.locator('#set-name').inputValue()) === 'Anthony' && (await p.locator('#set-weight').inputValue()) === '72' && (await p.locator('#set-ftp').inputValue()) === '200', 'réglages : profil de l’accueil retrouvé (Anthony, 72 kg, FTP 200)');
  await p.locator('#set-ftp').fill('245');
  await st.getByRole('button', { name: 'Enregistrer le profil' }).click();
  await st.getByRole('radio', { name: /Légère/ }).click();
  check((await p.evaluate(() => [localStorage.getItem('bikecake.ftp.v1'), localStorage.getItem('bikecake.quality.v1')])).join() === '245,"low"' ||
    (await p.evaluate(() => [localStorage.getItem('bikecake.ftp.v1'), localStorage.getItem('bikecake.quality.v1')])).join() === '245,low', 'FTP 245 et qualité 3D légère enregistrées');

  // ---------- Sauvegarde, effacement, restauration ----------
  const [dl] = await Promise.all([p.waitForEvent('download'), st.getByRole('button', { name: 'Télécharger une sauvegarde' }).click()]);
  const backupPath = await dl.path();
  const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  check(backup.app === 'BikeCake' && backup.data['bikecake.ftp.v1'] === '245' && /Anthony/.test(backup.data['bikecake.profile.v1']), `sauvegarde téléchargée (${Object.keys(backup.data).length} éléments)`);
  await st.getByRole('button', { name: 'Tout effacer' }).click();
  await st.getByRole('button', { name: /Toucher encore/ }).click();
  await p.waitForTimeout(1200);
  check(await p.getByRole('dialog', { name: 'Bienvenue dans BikeCake' }).isVisible(), 'tout effacé : l’app repart de zéro (accueil)');
  await p.evaluate(() => localStorage.setItem('bikecake.onboarded.v1', '1'));
  await p.reload();
  await p.getByRole('button', { name: 'Réglages' }).click();
  await p.locator('input[aria-label="Fichier de sauvegarde"]').setInputFiles(backupPath);
  await p.waitForTimeout(1800);
  await p.getByRole('button', { name: 'Réglages' }).click();
  check((await p.locator('#set-name').inputValue()) === 'Anthony' && (await p.locator('#set-ftp').inputValue()) === '245', 'sauvegarde restaurée : profil et FTP revenus');
  await p.getByRole('dialog', { name: 'Réglages' }).getByRole('button', { name: 'Fermer' }).click();

  // ---------- Plantage en pleine séance ----------
  await p.getByRole('button', { name: 'Rechercher le trainer' }).click();
  await waitConnected(p);
  await nav(p, 'Séances');
  await p.locator('.wo-list li', { hasText: 'Récupération active' }).getByRole('button', { name: 'Lancer' }).click();
  await passLoading(p);
  await p.waitForTimeout(12_000);
  await p.reload(); // « plantage »
  await p.waitForTimeout(800);
  check(await p.locator('.navbar').getByRole('button', { name: 'En selle' }).isVisible(), 'après le plantage : « En selle » ramène à la sortie interrompue');
  await nav(p, 'Rouler');
  const hint = await p.locator('.workout').innerText();
  check(/« Récupération active » a été interrompue à 0:1\d/.test(hint), `après le plantage : séance retrouvée (« ${(hint.match(/interrompue à [\d:]+/) || [''])[0]} »)`);
  await p.getByRole('button', { name: 'Rechercher le trainer' }).click();
  await waitConnected(p);
  await p.getByRole('button', { name: 'Reprendre la séance' }).click();
  await p.waitForTimeout(500);
  const playing = await p.locator('.workout').innerText();
  check(/Récupération active/.test(playing) && /0:1\d \/ 30:00/.test(playing), `la séance reprend où elle en était (pas à zéro) : ${(playing.match(/\d+:\d+ \/ 30:00/) || ['?'])[0]}`);
  check(/En pause/.test(await p.locator('.ride').innerText()), 'la sortie de la séance est reprise elle aussi');
  await p.getByRole('button', { name: 'Reprendre' }).first().click();
  await p.waitForTimeout(3000);
  check(/Enregistrement/.test(await p.locator('.ride').innerText()), 'et repart');
  check(errors.length === 0, `aucune erreur JavaScript (dev) ${errors.join(' ')}`);

  // ---------- PWA (version de production) ----------
  const ctx2 = await b.newContext({ viewport: { width: 1180, height: 820 } });
  const q = await ctx2.newPage();
  await q.addInitScript(fake, 'normal');
  await q.goto(PREVIEW);
  const manifest = await q.evaluate(async () => {
    const href = document.querySelector('link[rel=manifest]')?.getAttribute('href');
    const m = await (await fetch(href)).json();
    const icons = await Promise.all(m.icons.map(async (i) => (await fetch(i.src)).ok));
    return { name: m.name, display: m.display, icons: icons.every(Boolean), n: m.icons.length };
  });
  check(manifest.name === 'BikeCake' && manifest.display === 'standalone' && manifest.icons && manifest.n === 3, 'manifeste d’app valide (nom, plein écran, 3 icônes)');
  const sw = await q.evaluate(async () => { const r = await navigator.serviceWorker.ready; return r.active?.scriptURL ?? ''; });
  check(/sw\.js\?v=\w/.test(sw), `service worker actif, propre à cette version (${sw.split('/').pop()})`);
  // l'app range ses fichiers pour l'ouverture hors ligne : on attend que son code principal y soit
  await q.waitForFunction(async () => {
    const k = await caches.keys();
    if (!k.length) return false;
    const urls = (await (await caches.open(k[0])).keys()).map((r) => r.url);
    return urls.some((u) => /\/assets\/index-[\w-]+\.js$/.test(u)) && urls.some((u) => /\/assets\/index-[\w-]+\.css$/.test(u));
  }, null, { timeout: 20_000, polling: 500 }).catch(() => {});
  await q.waitForTimeout(500);
  await ctx2.setOffline(true);
  await q.reload();
  await q.waitForTimeout(1500);
  check((await q.title()) === 'BikeCake' && (await q.locator('h1').innerText()) === 'BikeCake' && await q.getByRole('button', { name: 'Mode démo' }).isVisible(), 'hors connexion : l’app s’ouvre quand même');
  const keys = await q.evaluate(async () => caches.keys());
  check(keys.length === 1 && keys[0].startsWith('bikecake-') && keys[0] !== 'bikecake-v1', `un seul cache, celui de la version (${keys.join(', ')})`);
  await q.getByRole('button', { name: 'Mode démo' }).click();
  await q.waitForFunction(() => document.querySelector('.device')?.innerText.includes('Connecté'), null, { timeout: 10_000 }).catch(() => {});
  check(/Connecté/.test(await q.locator('.device').first().innerText()), 'hors connexion : mode démo utilisable');
  await b.close();
})();
