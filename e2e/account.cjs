// Comptes sans mot de passe ni courriel, via le vrai Worker local : clé d'accès (authentificateur virtuel de
// Chromium, comme Face ID ou Touch ID), connexion sur un 2e appareil avec la même clé (synchronisée, comme par
// iCloud), code de liaison pour un navigateur sans clé d'accès (comme Bluefy sur iPad), progression fusionnée,
// déconnexion, suppression. Lancer `npm run dev:worker:test` et `npm run dev`, puis `node e2e/account.cjs`.
const { chromium } = require('playwright');
const { nav } = require('./nav.cjs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [compte] ${label}`); if (!cond) process.exitCode = 1; };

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
  await nav(p, 'Profil');
  return p;
}
const card = (p) => p.locator('.account');

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  // A : progression (quête Déclic, 500 kJ), nom Anthony, garage aéro, jeton Strava (ne doit jamais partir)
  const A = await device(b, {
    'bikecake.profile.v1': JSON.stringify({ id: 'cAnthony01', name: 'Anthony', color: '#ff5d8f' }),
    'bikecake.game.v1': JSON.stringify({ unlocked: { click: 1000 }, workKj: 500, rideS: 1200 }),
    'bikecake.look.v1': JSON.stringify({ bike: 'aero' }),
    'bikecake.ftp.v1': '250',
    'bikecake.strava.v1': JSON.stringify({ access_token: 'SECRET-A' }),
  });
  check(await card(A).isVisible() && /ni courriel/.test(await card(A).innerText()), 'Profil : carte « Compte », sans mot de passe ni courriel');
  await card(A).getByRole('button', { name: 'Créer mon compte' }).click();
  await A.waitForTimeout(2500);
  check(/Connecté/.test(await card(A).innerText()) && /synchronisée/.test(await card(A).innerText()), 'A : compte créé avec une clé d’accès, progression synchronisée');
  const creds = (await A.cdp.send('WebAuthn.getCredentials', { authenticatorId: A.auth })).credentials;
  check(creds.length === 1 && creds[0].isResidentCredential && creds[0].rpId === 'localhost', 'une clé d’accès « BikeCake » enregistrée sur l’appareil (liée au domaine)');

  // B : un autre appareil où la même clé est synchronisée (iCloud) : « Me connecter »
  const B = await device(b, { 'bikecake.game.v1': JSON.stringify({ unlocked: { heart: 3000 }, workKj: 100, rideS: 10 }) });
  await B.cdp.send('WebAuthn.addCredential', { authenticatorId: B.auth, credential: creds[0] });
  await card(B).getByRole('button', { name: 'Me connecter' }).click();
  await B.waitForTimeout(3000);
  await B.waitForLoadState('load');
  await nav(B, 'Profil');
  const gB = JSON.parse(await B.evaluate(() => localStorage.getItem('bikecake.game.v1')));
  check(/Connecté/.test(await card(B).innerText()), 'B : connecté avec la même clé d’accès');
  check(gB.unlocked.click && gB.unlocked.heart && gB.workKj === 500, `B : progressions fusionnées (quêtes des deux appareils, ${gB.workKj} kJ)`);
  check(/Anthony/.test(await B.locator('.me-head').innerText()), 'B : reprend le nom du compte');
  check((await B.evaluate(() => localStorage.getItem('bikecake.strava.v1'))) === null, 'les jetons Strava ne passent jamais par le compte');

  // C : comme Bluefy (pas de clés d'accès) : code de liaison affiché par A
  const C = await device(b, { 'bikecake.game.v1': JSON.stringify({ unlocked: { 'first-contact': 2000 }, workKj: 800, rideS: 600 }) }, { passkeys: false });
  check(/ne gère pas les clés d’accès/.test(await card(C).innerText()) && !(await card(C).getByRole('button', { name: 'Créer mon compte' }).count()), 'C (sans clés d’accès) : on lui propose le code de liaison');
  await card(C).getByLabel('Code de liaison').fill('ABCD-2345');
  await card(C).getByRole('button', { name: 'Relier cet appareil' }).click();
  await C.waitForTimeout(800);
  check(/n’est pas valable/.test(await card(C).innerText()), 'code de liaison faux : message clair');
  await card(A).getByRole('button', { name: 'Relier un autre appareil' }).click();
  await A.waitForTimeout(800);
  const code = (await card(A).getByLabel('Code de liaison').innerText()).trim();
  check(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code) && /Valable encore \d+:\d\d/.test(await card(A).innerText()), `A affiche un code de liaison (${code}), valable 10 min`);
  await card(C).getByLabel('Code de liaison').fill(code.toLowerCase());
  await card(C).getByRole('button', { name: 'Relier cet appareil' }).click();
  await C.waitForTimeout(3000);
  await C.waitForLoadState('load');
  await nav(C, 'Profil');
  const gC = JSON.parse(await C.evaluate(() => localStorage.getItem('bikecake.game.v1')));
  check(/Connecté/.test(await card(C).innerText()), 'C : relié au compte par le code');
  check(gC.unlocked.click && gC.unlocked.heart && gC.unlocked['first-contact'] && gC.workKj === 800, `C : les trois progressions fusionnées (${gC.workKj} kJ)`);
  check(JSON.parse(await C.evaluate(() => localStorage.getItem('bikecake.look.v1'))).bike === 'aero', 'C : reprend le garage du compte (vélo aéro)');
  const reuse = await C.evaluate(async (c) => (await fetch('/api/auth/link/use', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: c }) })).status, code);
  check(reuse === 400, 'un code de liaison ne sert qu’une fois');

  // Déconnexion de C, suppression du compte depuis A : la clé ne connecte plus personne
  await card(C).getByRole('button', { name: 'Se déconnecter' }).click();
  await C.waitForTimeout(800);
  check(await card(C).getByLabel('Code de liaison').isVisible(), 'C : déconnecté, sa progression reste sur l’appareil');
  await card(A).getByRole('button', { name: 'Supprimer mon compte' }).click();
  await A.getByRole('dialog', { name: 'Supprimer ton compte ?' }).getByRole('button', { name: 'Supprimer' }).click();
  await A.waitForTimeout(800);
  check(await card(A).getByRole('button', { name: 'Me connecter' }).isVisible(), 'A : compte supprimé');
  await card(B).getByRole('button', { name: 'Se déconnecter' }).click();
  await B.waitForTimeout(500);
  await card(B).getByRole('button', { name: 'Me connecter' }).click();
  await B.waitForTimeout(2000);
  check(/aucun compte/.test(await card(B).innerText()), 'après suppression : la clé ne connecte plus (message clair)');
  const bad = await A.evaluate(async () => (await fetch('/api/account', { headers: { authorization: 'Bearer jeton-invalide-0123456789' } })).status);
  check(bad === 401, 'sans jeton valide : accès refusé (401)');

  const errs = [...A.errors, ...B.errors, ...C.errors];
  check(errs.length === 0, `aucune erreur JavaScript ${errs.join(' ')}`);
  await b.close();
})();
