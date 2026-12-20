// Comptes sans mot de passe (code par courriel) via le vrai Worker local : connexion, progression fusionnée
// entre deux appareils, déconnexion, suppression. Le Worker de test renvoie le code dans la réponse au lieu
// d'envoyer un courriel (DEV_AUTH_ECHO, jamais en production).
// Lancer `npm run dev:worker:test` et `npm run dev`, puis `node e2e/account.cjs`.
const { chromium } = require('playwright');
const { nav } = require('./nav.cjs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [compte] ${label}`); if (!cond) process.exitCode = 1; };
const EMAIL = `test-${Date.now()}@exemple.ca`;

async function device(b, init) {
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 } });
  await ctx.addInitScript((data) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('bikecake.onboarded.v1', '1');
    localStorage.setItem('bikecake.quality.v1', 'low');
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
  }, init);
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(URL0);
  await nav(p, 'Profil');
  return p;
}

async function signIn(p, email) {
  const card = p.locator('.account');
  await card.getByLabel('Adresse courriel').fill(email);
  const [res] = await Promise.all([p.waitForResponse((r) => r.url().endsWith('/api/auth/start')), card.getByRole('button', { name: 'Recevoir un code' }).click()]);
  const { devCode } = await res.json();
  check(/^\d{6}$/.test(devCode ?? ''), 'code à 6 chiffres envoyé (rendu par le Worker de test au lieu d’un courriel)');
  check(/Code envoyé à/.test(await card.innerText()), 'l’app dit où le code est parti');
  await card.getByLabel('Code reçu par courriel').fill(devCode === '000000' ? '111111' : '000000');
  await card.getByRole('button', { name: 'Valider' }).click();
  await p.waitForTimeout(600);
  check(/pas le bon code/.test(await card.innerText()), 'code faux : message clair');
  await card.getByLabel('Code reçu par courriel').fill(devCode);
  await card.getByRole('button', { name: 'Valider' }).click();
  await p.waitForTimeout(2500);
}

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  // Appareil A : progression (quête Déclic, 500 kJ), nom Anthony, garage aéro
  const A = await device(b, {
    'bikecake.profile.v1': JSON.stringify({ id: 'cAnthony01', name: 'Anthony', color: '#ff5d8f' }),
    'bikecake.game.v1': JSON.stringify({ unlocked: { click: 1000 }, workKj: 500, rideS: 1200 }),
    'bikecake.look.v1': JSON.stringify({ bike: 'aero' }),
    'bikecake.ftp.v1': '250',
    'bikecake.strava.v1': JSON.stringify({ access_token: 'SECRET-A' }),
  });
  check(await A.locator('.account').isVisible(), 'Profil : carte « Compte » (comptes ouverts sur ce serveur)');
  await signIn(A, EMAIL);
  check(new RegExp(`Connecté : ${EMAIL}`).test(await A.locator('.account').innerText()), 'A : connecté');
  check(/synchronisée/.test(await A.locator('.account').innerText()), 'A : progression synchronisée');

  // Appareil B : une autre progression (quête Premier contact, 800 kJ) ; à la connexion, tout est fusionné
  const B = await device(b, {
    'bikecake.profile.v1': JSON.stringify({ id: 'cAutre0002', name: 'Cycliste', color: '#4fd1a5' }),
    'bikecake.game.v1': JSON.stringify({ unlocked: { 'first-contact': 2000 }, workKj: 800, rideS: 600 }),
  });
  const xpB0 = await B.locator('.me-head').innerText();
  await signIn(B, EMAIL);
  await B.waitForLoadState('load');
  await B.waitForTimeout(1500);
  await nav(B, 'Profil');
  const game = JSON.parse(await B.evaluate(() => localStorage.getItem('bikecake.game.v1')));
  check(game.unlocked.click && game.unlocked['first-contact'] && game.workKj === 800, `B : progression fusionnée (quêtes des deux appareils, ${game.workKj} kJ)`);
  check(/Anthony/.test(await B.locator('.me-head').innerText()) && !/Anthony/.test(xpB0), 'B : reprend le nom du compte (même identité en ligne)');
  check(JSON.parse(await B.evaluate(() => localStorage.getItem('bikecake.look.v1'))).bike === 'aero', 'B : reprend le garage du compte (vélo aéro)');
  check((await B.evaluate(() => localStorage.getItem('bikecake.strava.v1'))) === null, 'les jetons Strava ne passent jamais par le compte');
  check(new RegExp(`Connecté : ${EMAIL}`).test(await B.locator('.account').innerText()), 'B : connecté après le rechargement');

  // Déconnexion de B, puis suppression du compte depuis A
  await B.locator('.account').getByRole('button', { name: 'Se déconnecter' }).click();
  await B.waitForTimeout(800);
  check(await B.locator('.account').getByLabel('Adresse courriel').isVisible(), 'B : déconnecté (formulaire de connexion de retour), sa progression reste sur l’appareil');
  await A.locator('.account').getByRole('button', { name: 'Supprimer mon compte' }).click();
  await A.getByRole('dialog', { name: 'Supprimer ton compte ?' }).getByRole('button', { name: 'Supprimer' }).click();
  await A.waitForTimeout(800);
  check(await A.locator('.account').getByLabel('Adresse courriel').isVisible(), 'A : compte supprimé');
  const after = await A.evaluate(async () => (await fetch('/api/account', { headers: { authorization: 'Bearer jeton-invalide-0123456789' } })).status);
  check(after === 401, 'sans jeton valide : accès refusé (401)');

  const errs = [...A.errors, ...B.errors];
  check(errs.length === 0, `aucune erreur JavaScript ${errs.join(' ')}`);
  await b.close();
})();
