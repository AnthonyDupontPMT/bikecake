// Phase 2 de bout en bout : parcours, sortie enregistrée, fichier FIT, Strava (simulé), reprise après plantage.
// Lancer `npm run dev` puis `node e2e/ride.cjs [dossier-captures]`.
const { nav, waitConnected, endRide } = require('./nav.cjs');
const { chromium } = require('playwright');
const { fake, IPAD_UA } = require('./bluefy-quirks.cjs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
let failed = false;
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [sortie] ${label}`); if (!cond) { failed = true; process.exitCode = 1; } };

async function decodeFit(bytes) {
  const { Decoder, Stream } = await import('@garmin/fitsdk');
  const d = new Decoder(Stream.fromByteArray(Array.from(bytes)));
  return { ok: d.isFIT() && d.checkIntegrity(), ...d.read() };
}

(async () => {
  const dir = process.argv[2];
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, userAgent: IPAD_UA, hasTouch: true, acceptDownloads: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(fake, 'normal');

  // Faux Strava (le Worker et Strava ne sont pas joignables ici)
  let stravaEnabled = false;
  const uploads = [];
  await ctx.route('**/api/strava/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path === '/api/strava/config') return route.fulfill({ json: stravaEnabled ? { enabled: true, clientId: '4242' } : { enabled: false } });
    if (path === '/api/strava/token') return route.fulfill({ json: { access_token: 'A', refresh_token: 'R', expires_at: Date.now() / 1000 + 3600, athlete: { firstname: 'Anthony' } } });
    if (path === '/api/strava/upload') { uploads.push(req.postDataBuffer()); return route.fulfill({ status: 201, json: { id: 1, status: 'Your activity is still being processed.' } }); }
    if (path === '/api/strava/upload/1') return route.fulfill({ json: { id: 1, activity_id: 987654, status: 'Your activity is ready.' } });
    return route.fulfill({ status: 404, json: {} });
  });

  await p.goto(URL0);
  await p.getByRole('button', { name: 'Rechercher le trainer' }).click();
  await waitConnected(p);
  check((await p.locator('.device').first().innerText()).includes('Connecté'), 'trainer connecté');
  check(!/README|serveur/.test(await p.locator('.rides').innerText()), 'Strava non configuré : aucun message technique tant qu’il n’y a pas de sortie');

  // Parcours
  await p.getByRole('tab', { name: 'Parcours' }).click();
  await p.waitForTimeout(800);
  check(await p.locator('.route-card').isVisible(), 'profil du parcours affiché');
  const lastSim = () => p.evaluate(() => { const w = window.__writes.filter((a) => a[0] === 0x11).pop(); return w && new DataView(Uint8Array.from(w).buffer).getInt16(3, true) / 100; });
  check((await lastSim()) === 0, 'Parcours : pente du départ (0 %) envoyée au trainer');
  await p.getByRole('button', { name: 'Vitesse plus dure' }).tap();
  await p.waitForTimeout(700);
  check((await lastSim()) === 1, 'Parcours : les vitesses s’ajoutent à la pente du profil');
  await p.getByRole('button', { name: 'Vitesse plus facile' }).tap();

  // Sortie : une balade lancée depuis l'accueil enregistre dès le départ
  check(/Enregistrement/.test(await p.locator('.ride').innerText()), 'balade lancée : l’enregistrement démarre tout seul');
  await p.waitForTimeout(12_000);
  const speed = parseFloat((await p.locator('.metrics').innerText()).match(/([\d.]+)\s*km\/h/)[1]);
  check(speed > 15 && speed < 40, `vitesse virtuelle plausible à 170 W (${speed} km/h)`);
  check(/0:[1-2]\d/.test(await p.locator('.ride').innerText()), 'chrono de la sortie qui tourne');
  // Rechargement en pleine sortie : la sauvegarde anti-plantage doit la retrouver
  await p.reload();
  await p.waitForTimeout(1000);
  check(/interrompue/.test(await p.locator('.ride').innerText()), 'après rechargement : sortie interrompue retrouvée');
  await p.getByRole('button', { name: 'Rechercher le trainer' }).click();
  await waitConnected(p);
  await p.getByRole('button', { name: 'Reprendre' }).first().click();
  await p.waitForTimeout(500);
  check(/En pause/.test(await p.locator('.ride').innerText()), 'sortie reprise, en pause');
  await p.locator('.ride').getByRole('button', { name: 'Reprendre' }).click();
  await p.waitForTimeout(4000);
  await endRide(p, { keepFinish: true });
  const fin = await p.locator('.finish').innerText().catch(() => '');
  check(/XP/.test(fin) && /km/.test(fin), 'écran de fin : bilan et XP gagnée');
  check(/Première sortie/.test(fin), 'écran de fin : la quête « Première sortie » apparaît');
  await p.locator('.finish').getByRole('button', { name: 'Voir mes sorties' }).click();
  await p.waitForTimeout(500);
  const summary = await p.locator('.summary').innerText();
  check(/Bravo/.test(summary) && /kJ/.test(summary), 'bilan de fin de sortie affiché');
  check(/Fichier FIT », puis strava\.com/.test(await p.locator('.rides').innerText()), 'Strava non configuré : repli « Fichier FIT » proposé avec la sortie');
  check((await p.locator('.quests .done').allTextContents()).some((t) => /Première sortie/.test(t)), 'quête « Première sortie » débloquée');

  // Fichier FIT téléchargé et valide
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('.summary').getByRole('button', { name: 'Fichier FIT' }).click()]);
  const fs = require('fs');
  const fitPath = await dl.path();
  const fit = await decodeFit(fs.readFileSync(fitPath));
  check(fit.ok && fit.errors.length === 0, `fichier FIT valide selon le SDK Garmin (${dl.suggestedFilename()})`);
  const sess = fit.messages.sessionMesgs[0];
  check(sess.sport === 'cycling' && sess.subSport === 'virtualActivity' && fit.messages.recordMesgs.length >= 14, `FIT : vélo virtuel, ${fit.messages.recordMesgs.length} points`);
  check(fit.messages.recordMesgs.some((r) => r.power === 170) && fit.messages.recordMesgs.some((r) => r.altitude > 100), 'FIT : puissance et altitude du parcours enregistrées');
  check(fit.messages.eventMesgs.filter((e) => e.eventType === 'stopAll').length >= 2, 'FIT : la pause (rechargement) est marquée');

  // Strava : connexion (retour OAuth) puis envoi
  stravaEnabled = true;
  await p.goto(URL0 + '?state=bikecake&code=abc&scope=read,activity:write');
  await p.waitForTimeout(1200);
  await nav(p, 'Moi');
  check(/Strava connecté \(Anthony\)/.test(await p.locator('.rides').innerText()), 'retour de Strava : compte connecté');
  check(!p.url().includes('code='), 'le code OAuth est retiré de l’adresse');
  await p.getByRole('button', { name: 'Envoyer à Strava' }).first().click();
  await p.waitForSelector('text=Voir sur Strava', { timeout: 10_000 }).catch(() => {});
  check(await p.getByRole('link', { name: 'Voir sur Strava' }).first().isVisible(), 'envoi à Strava : lien vers l’activité');
  const body = uploads[0] ? uploads[0].toString('latin1') : '';
  check(/name="file"/.test(body) && body.includes('.FIT'), 'le fichier envoyé à Strava est un FIT');
  check((await p.locator('.quests .done').allTextContents()).some((t) => /Vitrine/.test(t)), 'quête « Vitrine » débloquée');

  // Refus de l'autorisation sur Strava
  await p.goto(URL0 + '?state=bikecake&error=access_denied');
  await p.waitForTimeout(800);
  check(/autorisation refusée/.test(await p.locator('.rides').innerText()), 'autorisation refusée : message clair');

  check(errors.length === 0, `aucune erreur JavaScript ${errors.join(' ')}`);
  if (dir) await p.screenshot({ path: `${dir}/ride.png`, fullPage: true });
  await b.close();
  if (failed) console.log('Des contrôles ont échoué.');
})();
