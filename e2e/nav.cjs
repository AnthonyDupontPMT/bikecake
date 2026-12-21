// Aller à un écran de l'app. Menu : (En selle), Accueil, Garage, Profil. On ne roule qu'en lançant une sortie :
// Accueil → Solo / Monde libre / Salon privé → Balade / Entraînement / Course → « D'où pars-tu ? » → détails
// → écran de chargement du monde → Rouler. Les anciens noms d'écran restent compris :
//   Rouler        : la sortie en cours (« En selle »), sinon une balade solo sur la route choisie
//   Balade        : Solo → Balade → choix de la route (écran « Départ »)
//   Entraînement  : Solo → Entraînement → route choisie → liste des séances
//   Course        : Solo → Course → route choisie → courses
//   Salon privé   : Salon privé → Balade → route choisie → le salon (créer / rejoindre)
//   Monde libre   : Monde libre → Entraînement → route choisie → le monde libre rejoint, et la liste des séances
//   Solo          : Solo (choix de l'activité)
const ALIAS = { Moi: 'Profil', Routes: 'Balade', 'Séances': 'Entraînement', Courses: 'Course', 'En ligne': 'Salon privé' };
const FLOWS = {
  Solo: ['Solo'],
  Balade: ['Solo', 'Balade'],
  'Entraînement': ['Solo', 'Entraînement', 'route'],
  Course: ['Solo', 'Course', 'route'],
  'Salon privé': ['Salon privé', 'Balade', 'route'],
  'Monde libre': ['Monde libre', 'Entraînement', 'route'],
  'Salon privé · Course': ['Salon privé', 'Course', 'route'],
};

/** Vue de jeu : la 3D couvre tout l'écran ; on en sort par le menu de la sortie (« ‹ Accueil »). */
async function openPanel(p) {
  if (!(await p.locator('.ride-panel').isVisible())) {
    await p.getByRole('button', { name: 'Menu de la sortie' }).click();
    await p.waitForTimeout(200);
  }
}
async function leaveRide(p) {
  if (!(await p.locator('.screen[aria-label="Rouler"]').isVisible())) return;
  await openPanel(p);
  await p.locator('.ride-panel').getByRole('button', { name: '‹ Accueil' }).click();
  await p.waitForTimeout(300);
}

async function clickNav(p, label) {
  if (label !== 'En selle') await leaveRide(p);
  const b = p.locator('.navbar').getByRole('button', { name: label, exact: true });
  if ((await b.getAttribute('aria-current')) !== 'page' || label === 'Accueil') {
    await b.click({ noWaitAfter: true, timeout: 60_000 });
    // La 3D peut se préparer (quelques secondes sans carte graphique) ; on attend que la page réponde
    await p.waitForFunction(() => true, null, { timeout: 60_000 });
    await p.waitForTimeout(300);
  }
}

const visibleScreen = (p) => p.evaluate(() => document.querySelector('.screen:not([hidden])')?.getAttribute('aria-label'));

/** Choisit la route déjà sélectionnée (« Partir d'ici ») sur l'écran Départ. */
async function pickSelectedRoute(p) {
  await p.locator('.screen[aria-label="Départ"] li.selected').getByRole('button', { name: /Partir d’ici/ }).click({ timeout: 30_000 });
  await p.waitForTimeout(300);
}

/** Attend la fin de l'écran de chargement du monde (part tout seul quand tout est prêt ; sinon on appuie). */
/**
 * L'app ferme le menu de la sortie au départ (la route d'abord) ; les tests le rouvrent pour atteindre consigne,
 * séance, course… (menu: false pour vérifier l'arrivée telle que la voit le cycliste).
 */
async function passLoading(p, timeout = 120_000, { menu = true } = {}) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const dlg = p.locator('.world-loading');
    if (!(await dlg.count())) {
      await p.waitForTimeout(200);
      if (menu && (await p.locator('.screen[aria-label="Rouler"]').isVisible())) await openPanel(p);
      return true;
    }
    const go = dlg.locator('.wl-actions .btn.primary');
    if (await go.isEnabled().catch(() => false) && Date.now() - t0 > 3000) {
      await go.click({ timeout: 5000 }).catch(() => {});
    }
    await p.waitForTimeout(500);
  }
  return false;
}

async function flow(p, steps) {
  await clickNav(p, 'Accueil');
  const [entry, ...rest] = steps;
  await p.locator('.screen[aria-label="Accueil"] .mode-grid').getByRole('button', { name: entry, exact: true }).click();
  await p.waitForTimeout(200);
  // Une sortie roule déjà : on la termine d'abord (comme le ferait un cycliste), puis on recommence
  if (rest.length && (await p.locator(`.screen[aria-label="${entry}"]`).getByRole('button', { name: 'Y retourner' }).isVisible())) {
    await p.locator(`.screen[aria-label="${entry}"]`).getByRole('button', { name: 'Y retourner' }).click();
    await p.waitForTimeout(300);
    await endRide(p);
    return flow(p, steps);
  }
  for (const st of rest) {
    if (st === 'route') await pickSelectedRoute(p);
    else {
      const sc = await visibleScreen(p);
      await p.locator(`.screen[aria-label="${sc}"] .mode-grid`).getByRole('button', { name: st, exact: true }).click();
      await p.waitForTimeout(200);
    }
  }
  await p.waitForTimeout(300);
}

/**
 * Rouler : revenir à la sortie en cours, sinon lancer une balade solo sur la route choisie.
 * Le menu de la sortie (consigne, sortie, séance, équipement…) est ouvert, comme les tests l'attendent.
 */
async function enterRide(p) {
  if (!(await p.locator('.screen[aria-label="Rouler"]').isVisible())) {
    const back = p.locator('.navbar').getByRole('button', { name: 'En selle', exact: true });
    if (await back.count()) await clickNav(p, 'En selle');
    else {
      await flow(p, ['Solo', 'Balade']);
      await pickSelectedRoute(p);
      await passLoading(p);
      await p.waitForTimeout(300);
    }
  }
  if (await p.locator('.screen[aria-label="Rouler"]').isVisible()) await openPanel(p);
}

async function nav(p, label) {
  label = ALIAS[label] ?? label;
  if (label === 'Rouler') return enterRide(p);
  if (FLOWS[label]) return flow(p, FLOWS[label]);
  await clickNav(p, label);
}

/**
 * Attend que le trainer soit connecté (carte « Connecté »), au plus 12 s, puis 1 s de mesures.
 * Remplace une attente fixe : la 3D en rendu logiciel (sans carte graphique) peut ralentir la connexion.
 */
async function waitConnected(p) {
  await p.waitForFunction(() => document.querySelector('.device')?.innerText.includes('Connecté'), null, { timeout: 12_000 }).catch(() => {});
  await p.waitForTimeout(1000);
  // comme avant, on se met en selle une fois le trainer connecté (sauf si une fenêtre est ouverte, comme l'accueil)
  if (!(await p.locator('[role="dialog"]').count())) await nav(p, 'Rouler');
}

/** Termine la sortie en cours (bouton du haut, puis confirmation) et ferme l'écran de fin s'il s'ouvre. */
async function endRide(p, { keepFinish = false } = {}) {
  await openPanel(p);
  await p.locator('.ride-top').getByRole('button', { name: /Terminer|Abandonner/ }).click();
  await p.locator('.confirm').getByRole('button', { name: /Terminer|Abandonner/ }).click();
  await p.waitForTimeout(800);
  if (!keepFinish && (await p.locator('.finish-back').count())) await p.locator('.finish').getByRole('button', { name: 'Retour à l’accueil' }).click();
}

module.exports = { nav, waitConnected, passLoading, pickSelectedRoute, endRide, enterRide, openPanel, leaveRide };
