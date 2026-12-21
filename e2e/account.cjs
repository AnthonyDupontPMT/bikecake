// Comptes : écran de connexion à l'ouverture (connexion, création avec un nom unique, code de liaison, invité),
// via le vrai Worker local. Clés d'accès avec l'authentificateur virtuel de Chromium (comme Face ID ou Touch ID) ;
// 2e appareil avec la même clé (synchronisée, comme par iCloud) ; navigateur sans clé d'accès (comme Bluefy).
// Lancer `npm run dev:worker:test` et `npm run dev`, puis `node e2e/account.cjs`.
const { chromium } = require('playwright');
const { nav } = require('./nav.cjs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [compte] ${label}`); if (!cond) process.exitCode = 1; };
const NAME = `Anthony ${Date.now().toString(36).slice(-4)}`;

async function device(b, init, { passkeys = true } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 } });
  await ctx.addInitScript(([data, noKeys]) => {
    if (noKeys) { delete window.PublicKeyCredential; } // navigateur sans clé d'accès (Bluefy)
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('bikecake.onboarded.v1', '1');
    localStorage.setItem('bikecake.quality.v1', 'low');
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
  }, [init, !passkeys]);
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  if (passkeys) {
    p.cdp = await ctx.newCDPSession(p);
    await p.cdp.send('WebAuthn.enable');
    p.auth = (await p.cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    })).authenticatorId;
  }
  await p.goto(URL0);
  await p.waitForTimeout(600);
  return p;
}
const welcome = (p) => p.getByRole('dialog', { name: 'Bienvenue sur BikeCake' });
const card = (p) => p.locator('.account');

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  // A : à l'ouverture, l'écran de connexion ; il crée son compte avec un nom
  const A = await device(b, {
    'bikecake.game.v1': JSON.stringify({ unlocked: { click: 1000 }, workKj: 500, rideS: 1200 }),
    'bikecake.look.v1': JSON.stringify({ bike: 'aero' }),
    'bikecake.strava.v1': JSON.stringify({ access_token: 'SECRET-A' }),
  });
  const w = welcome(A);
  check(await w.isVisible(), 'ouverture : écran de connexion');
  for (const n of ['Me connecter', 'Créer mon compte', 'J’ai un code de liaison', 'Continuer en invité']) check(await w.getByRole('button', { name: n }).isVisible(), `écran de connexion : « ${n} »`);
  await w.getByRole('button', { name: 'Créer mon compte' }).click();
  await w.getByLabel('Nom de cycliste').fill('x');
  await A.waitForTimeout(600);
  check(/2 à 20 caractères/.test(await w.innerText()) && await w.getByRole('button', { name: 'Créer mon compte' }).isDisabled(), 'nom trop court : refusé');
  await w.getByLabel('Nom de cycliste').fill(NAME);
  await A.waitForFunction(() => /libre/.test(document.querySelector('.name-hint')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {});
  check(/Ce nom est libre/.test(await w.innerText()), `nom « ${NAME} » : libre`);
  await w.getByRole('button', { name: 'Créer mon compte' }).click();
  await A.waitForTimeout(2500);
  check(!(await w.count()), 'compte créé : on entre dans l’app');
  check(new RegExp(NAME).test(await A.locator('.screen[aria-label="Accueil"]').innerText()), 'l’accueil salue par le nom du compte');
  await nav(A, 'Garage');
  check((await A.locator('#garage-name').inputValue()) === NAME && (await A.locator('#garage-name').getAttribute('readonly')) !== null, 'garage : le nom du compte, verrouillé');
  await nav(A, 'Profil');
  check(new RegExp(`Connecté : ${NAME}`).test(await card(A).innerText()), 'Profil : connecté, avec son nom');
  const creds = (await A.cdp.send('WebAuthn.getCredentials', { authenticatorId: A.auth })).credentials;

  // B : un autre appareil ; il essaie le même nom (pris, majuscules différentes), puis se connecte avec la clé synchronisée
  const B = await device(b, { 'bikecake.game.v1': JSON.stringify({ unlocked: { heart: 3000 }, workKj: 100, rideS: 10 }) });
  await welcome(B).getByRole('button', { name: 'Créer mon compte' }).click();
  await welcome(B).getByLabel('Nom de cycliste').fill(NAME.toUpperCase());
  await B.waitForFunction(() => /pris/.test(document.querySelector('.name-hint')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {});
  check(/déjà pris/.test(await welcome(B).innerText()) && await welcome(B).getByRole('button', { name: 'Créer mon compte' }).isDisabled(), 'même nom (en majuscules) : « déjà pris »');
  await welcome(B).getByRole('button', { name: '‹ Retour' }).click();
  await B.cdp.send('WebAuthn.addCredential', { authenticatorId: B.auth, credential: creds[0] });
  await welcome(B).getByRole('button', { name: 'Me connecter' }).click();
  await B.waitForTimeout(3000);
  await B.waitForLoadState('load');
  await nav(B, 'Profil');
  const gB = JSON.parse(await B.evaluate(() => localStorage.getItem('bikecake.game.v1')));
  check(new RegExp(`Connecté : ${NAME}`).test(await card(B).innerText()), 'B : connecté avec la même clé d’accès, même nom');
  check(gB.unlocked.click && gB.unlocked.heart && gB.workKj === 500, `B : progressions fusionnées (${gB.workKj} kJ)`);
  check((await B.evaluate(() => localStorage.getItem('bikecake.strava.v1'))) === null, 'les jetons Strava ne passent jamais par le compte');

  // Changer de nom depuis Profil → Compte (vérifié lui aussi)
  const NEW = `${NAME} bis`.slice(0, 20);
  await card(B).getByRole('button', { name: 'Changer de nom' }).click();
  await card(B).getByLabel('Nom de cycliste').fill(NEW);
  await B.waitForFunction(() => /libre/.test(document.querySelector('.account .name-hint')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {});
  await card(B).getByRole('button', { name: 'Enregistrer le nom' }).click();
  await B.waitForTimeout(800);
  check(new RegExp(`Connecté : ${NEW}`).test(await card(B).innerText()) && /Salut/.test(await B.locator('.screen[aria-label="Accueil"]').innerText()) && new RegExp(NEW).test(await B.locator('.screen[aria-label="Accueil"]').innerText()), `renommé « ${NEW} » : partout dans l’app`);

  // C : comme Bluefy (pas de clés d'accès) : l'écran de connexion propose le code de liaison et l'invité
  const C = await device(b, {}, { passkeys: false });
  check(/ne gère pas les clés d’accès/.test(await welcome(C).innerText()) && !(await welcome(C).getByRole('button', { name: 'Créer mon compte' }).count()), 'sans clé d’accès : code de liaison et invité seulement');
  await nav(A, 'Profil');
  await card(A).getByRole('button', { name: 'Relier un autre appareil' }).click();
  await A.waitForTimeout(800);
  const code = (await card(A).getByLabel('Code de liaison').innerText()).trim();
  await welcome(C).getByRole('button', { name: 'J’ai un code de liaison' }).click();
  await welcome(C).getByLabel('Code de liaison').fill(code.toLowerCase());
  await welcome(C).getByRole('button', { name: 'Relier cet appareil' }).click();
  await C.waitForTimeout(3000);
  await C.waitForLoadState('load');
  await C.waitForTimeout(800);
  check(!(await welcome(C).count()) && new RegExp(NEW).test(await C.locator('.screen[aria-label="Accueil"]').innerText()), 'C : relié par le code, avec le nom du compte');

  // Invité : on entre sans compte ; le choix est retenu ; se déconnecter ramène à l'écran de connexion
  const D = await device(b, {});
  await welcome(D).getByRole('button', { name: 'Continuer en invité' }).click();
  check(!(await welcome(D).count()) && await D.locator('.screen[aria-label="Accueil"]').isVisible(), 'invité : on entre dans l’app');
  await D.reload();
  await D.waitForTimeout(800);
  check(!(await welcome(D).count()), 'invité : le choix est retenu');
  await nav(C, 'Profil');
  await card(C).getByRole('button', { name: 'Se déconnecter' }).click();
  await C.waitForTimeout(800);
  check(await welcome(C).isVisible(), 'se déconnecter : retour à l’écran de connexion');

  // Supprimer le compte : le nom redevient libre
  await nav(A, 'Profil');
  await card(A).getByRole('button', { name: 'Supprimer mon compte' }).click();
  await A.getByRole('dialog', { name: 'Supprimer ton compte ?' }).getByRole('button', { name: 'Supprimer' }).click();
  await A.waitForTimeout(800);
  check(await welcome(A).isVisible(), 'compte supprimé : retour à l’écran de connexion');
  const free = await A.evaluate(async (n) => (await (await fetch('/api/auth/name', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: n }) })).json()).available, NEW);
  check(free === true, 'compte supprimé : son nom redevient libre');

  // E : premier lancement avec création de compte : l'écran « Ton profil » reprend le nom du compte, explique la FTP
  // et peut être passé
  const E = await device(b, { 'bikecake.onboarded.v1': '0' });
  const NE = `Onb ${Date.now().toString(36).slice(-4)}`;
  await welcome(E).getByRole('button', { name: 'Créer mon compte' }).click();
  await welcome(E).getByLabel('Nom de cycliste').fill(NE);
  await E.waitForFunction(() => /libre/.test(document.querySelector('.name-hint')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {});
  await welcome(E).getByRole('button', { name: 'Créer mon compte' }).click();
  await E.waitForTimeout(2500);
  const ob = E.getByRole('dialog', { name: 'Bienvenue dans BikeCake' });
  const obText = await ob.innerText().catch(() => '');
  check(new RegExp(`Ton profil, ${NE}`).test(obText) && !(await E.locator('#ob-name').count()), 'profil après création du compte : nom du compte repris, pas redemandé');
  check(/une heure/.test(obText) && /séances/.test(obText), 'profil : la FTP est expliquée');
  await ob.getByRole('button', { name: 'Passer cette étape' }).click();
  check(/Ton home trainer/.test(await ob.innerText()), 'profil : « Passer cette étape » mène à l’étape suivante');

  // Téléphone capteur relié par le compte : deux appareils du même compte partagent le même lien
  const viaAccount = await E.evaluate(() => new Promise((done) => {
    const tok = JSON.parse(localStorage.getItem('bikecake.account.v1')).token;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const url = (role) => `${proto}://${location.host}/api/sensor?role=${role}&token=${encodeURIComponent(tok)}`;
    const screen = new WebSocket(url('display'));
    screen.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'c') { done(m.rpm); screen.close(); }
    };
    screen.onopen = () => {
      const phone = new WebSocket(url('sensor'));
      phone.onopen = () => setTimeout(() => phone.send(JSON.stringify({ t: 'c', rpm: 84, q: 0.9 })), 300);
    };
    setTimeout(() => done(null), 8000);
  }));
  check(viaAccount === 84, `téléphone capteur relié par le compte : cadence reçue par l’écran (${viaAccount})`);

  const errs = [...A.errors, ...B.errors, ...C.errors, ...D.errors, ...E.errors];
  check(errs.length === 0, `aucune erreur JavaScript ${errs.join(' ')}`);
  await b.close();
})();
