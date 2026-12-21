// Imite les défauts connus de Bluefy (iPad) et déroule le parcours complet avec un faux D100.
// Lancer `npm run dev` puis `node e2e/bluefy-quirks.cjs [dossier-captures]`.
const { nav } = require('./nav.cjs');
const { chromium } = require('playwright');

const fake = (mode) => {
  // Les tests sautent l'accueil du premier lancement (testé à part dans e2e/polish.cjs).
  try { if (mode !== 'onboarding' && !localStorage.getItem('bikecake.onboarded.v1')) localStorage.setItem('bikecake.onboarded.v1', '1'); } catch { /* rien */ }
  // Les tests roulent en qualité « Belle » (rendu logiciel, sans carte graphique : Photo y est très lent) ; le rendu
  // Photo, défaut de l'app, a son propre test (e2e/photo.cjs). Un test qui choisit sa qualité garde la sienne.
  try { if (!localStorage.getItem('bikecake.quality.v1')) localStorage.setItem('bikecake.quality.v1', 'high'); } catch { /* rien */ }
  // Les tests entrent en invité (l'écran de connexion a son propre test : e2e/account.cjs)
  try { if (mode !== 'onboarding' && !sessionStorage.getItem('test.noGuest')) localStorage.setItem('bikecake.guest.v1', '1'); } catch { /* rien */ }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let busy = false;
  // iOS refuse une opération GATT pendant qu'une autre est en cours.
  const gatt = async (fn) => {
    if (busy) throw { message: 'GATT operation already in progress' };
    busy = true;
    try { await sleep(30); return await fn(); } finally { busy = false; }
  };
  const isLong = (u) => typeof u === 'string' && /^0000[0-9a-f]{4}-0000-1000-8000-00805f9b34fb$/.test(u);
  const sh = (u) => { if (!isLong(u)) throw 2; return parseInt(u.slice(4, 8), 16); };
  window.__writes = []; window.__violations = [];
  class Ch extends EventTarget {
    constructor(read, onWrite) { super(); this.read = read; this.onWrite = onWrite; }
    readValue() { return gatt(async () => { if (!this.read) throw new Error('nr'); return new DataView(Uint8Array.from(this.read).buffer); }); }
    startNotifications() { return gatt(async () => { this.on = true; return this; }); }
    // Pas de writeValueWithResponse ni writeValueWithoutResponse (anciennes versions de Bluefy).
    writeValue(b) { return gatt(async () => { const a = [...new Uint8Array(b.buffer ?? b, b.byteOffset ?? 0, b.byteLength)]; window.__writes.push(a); this.onWrite?.(a); }); }
    push(a) { if (!this.on) return; this.value = new DataView(Uint8Array.from(a).buffer); this.dispatchEvent(new Event('characteristicvaluechanged')); }
  }
  let ergW = null, grade = 0;
  // Comme le vrai D100 : ERG 50–600 W, résistance 0–10 (0..100 en dixièmes) ; hors plage = paramètre invalide.
  const cp = new Ch(null, (a) => {
    let code = 0x01;
    if (a[0] === 0x05) { const w = a[1] | (a[2] << 8); if (w < 50 || w > 600) code = 0x03; else ergW = w; }
    if (a[0] === 0x04 && a[1] > 100) code = 0x03;
    if (a[0] === 0x04 && code === 0x01) { ergW = null; window.__resistance = a[1] / 10; }
    if (a[0] === 0x11) { ergW = null; grade = new DataView(Uint8Array.from(a).buffer).getInt16(3, true) / 100; }
    window.__results = [...(window.__results || []), [a[0], code]];
    setTimeout(() => cp.push([0x80, a[0], code]), 20);
  });
  const bike = new Ch();
  const enc = (s) => [...new TextEncoder().encode(s)];
  // Fonctions 0x4001 / 0xa00c (pas de cadence), plage ERG 50–600 W, résistance 0–10.
  const ftms = new Map([[0x2acc, new Ch([0x01,0x40,0,0,0x0c,0xa0,0,0])],[0x2ad8, new Ch([50,0,0x58,0x02,1,0])],[0x2ad6, new Ch([0,0,100,0,1,0])],[0x2ad2, bike],[0x2ad9, cp],[0x2ada, new Ch()]]);
  const dis = new Map([[0x2a29, new Ch(enc('DECATHLON'))],[0x2a24, new Ch(enc('355194'))],[0x2a26, new Ch(enc('0.108'))]]);
  const svc = (m) => ({ getCharacteristic: (u) => gatt(async () => { const c = m.get(sh(u)); if (!c) throw { message: 'No Characteristics matching UUID' }; return c; }) });
  const services = new Map([[0x1826, svc(ftms)], [0x180a, svc(dis)]]);
  const device = new EventTarget(); device.name = 'VANRYSEL-HT-be05'; // pas de device.id
  const server = {
    connected: false,
    connect: () => gatt(async () => { server.connected = true; return server; }),
    disconnect() { server.connected = false; device.dispatchEvent(new Event('gattserverdisconnected')); },
    getPrimaryService: (u) => gatt(async () => { const s = services.get(sh(u)); if (!s) throw { message: 'No Services matching UUID' }; return s; }),
  };
  device.gatt = server;
  window.__drop = () => server.disconnect();
  let t = 0;
  setInterval(() => {
    t++;
    const p = Math.round(ergW ?? (window.__resistance !== undefined ? 80 + window.__resistance * 20 : 170 + grade * 20));
    const speed = Math.round(Math.max(5, 32 - grade) * 100);
    // Format réel du D100 : drapeaux 0x0040 (vitesse + puissance), suivis d'octets non décrits.
    window.__power = p;
    bike.push([0x40, 0x00, speed & 255, speed >> 8, p & 255, p >> 8, 0, 0, 0x3e, 0x0f, 0, 0, 0x1c, 0, 0xe8, 0x03]);
  }, 250);
  Object.defineProperty(navigator, 'bluetooth', { value: { async requestDevice(o) {
    window.__requests = (window.__requests || 0) + 1;
    const all = [...(o.filters || []).flatMap((f) => f.services || []), ...(o.optionalServices || [])];
    if (all.some((u) => !isLong(u))) { window.__violations.push('numeric uuid'); throw 2; }
    if ((o.filters || []).some((f) => f.namePrefix)) { window.__violations.push('namePrefix'); throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError'); }
    if (mode === 'no-adv' && !o.acceptAllDevices) throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError');
    return device;
  } } });
};

const IPAD_UA = 'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1 Bluefy';

async function run(mode, dir) {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1180, height: 820 }, userAgent: IPAD_UA, hasTouch: true });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(fake, mode);
  await p.goto(process.env.URL ?? 'http://localhost:5173/');
  const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [${mode}] ${label}`); if (!cond) process.exitCode = 1; };
  await p.getByRole('button', { name: 'Rechercher le trainer' }).click();
  await p.waitForTimeout(800);
  if (mode === 'no-adv') {
    check(await p.locator('.hint').isVisible(), 'liste vide → conseil « Tous les appareils » affiché');
    await p.getByRole('button', { name: 'Tous les appareils', exact: true }).click();
  }
  // la connexion prend ~2 s ; la 3D (rendu logiciel, sans carte graphique) peut la ralentir un peu
  await p.locator('.device').first().getByText('Connecté', { exact: true }).waitFor({ timeout: 10_000 }).catch(() => {});
  await p.waitForTimeout(1000);
  await nav(p, 'Rouler');
  const card = await p.locator('.device').first().innerText();
  check(card.includes('Connecté') && card.includes('VANRYSEL-HT-be05') && card.includes('DECATHLON'), 'trainer connecté, infos lues');
  check(await p.evaluate(() => window.__violations.length === 0), 'aucune option refusée par Bluefy (UUID numérique, namePrefix)');
  const m = await p.locator('.metrics').innerText();
  check(/170\s*W/.test(m) && /non fournie/.test(m), 'mesures affichées (cadence « non fournie », comme le D100)');
  const lastSim = async () => p.evaluate(() => { const w = window.__writes.filter((a) => a[0] === 0x11).pop(); return w && new DataView(Uint8Array.from(w).buffer).getInt16(3, true) / 100; });
  const allOk = async () => p.evaluate(() => (window.__results || []).every(([, c]) => c === 1));
  // Vitesses en Libre : boutons à l'écran
  for (let i = 0; i < 3; i++) await p.getByRole('button', { name: 'Vitesse plus dure' }).tap();
  await p.waitForTimeout(800);
  check((await lastSim()) === 3 && /15\s*\/ 24/.test(await p.locator('.gears').innerText()), 'Libre : 3 × « + » → vitesse 15, pente ressentie +3 % envoyée');
  check(/23\d\s*W/.test(await p.locator('.metrics').innerText()), 'la puissance monte avec la vitesse (≈ 230 W)');
  // Vitesses au clavier (BikeControl en mode clavier Bluetooth)
  await p.keyboard.press('-'); await p.keyboard.press('-');
  await p.waitForTimeout(800);
  check((await lastSim()) === 1, 'clavier : 2 × « - » → pente ressentie +1 %');
  await p.keyboard.press('+');
  await p.waitForTimeout(800);
  check((await lastSim()) === 2, 'clavier : « + » → pente ressentie +2 %');
  // Pente : la route + la vitesse
  await p.getByRole('tab', { name: 'Pente' }).click();
  for (let i = 0; i < 10; i++) await p.getByRole('button', { name: 'Augmenter' }).tap();
  await p.waitForTimeout(1500);
  check((await lastSim()) === 7, 'Pente : route +5 % et vitesse 14 → +7 % envoyés et acceptés');
  check(await allOk(), 'toutes les commandes acceptées par le trainer jusque-là');
  // Résistance : échelle du trainer (0–10), jamais hors plage
  await p.getByRole('tab', { name: 'Résistance' }).click();
  for (let i = 0; i < 30; i++) await p.getByRole('button', { name: 'Augmenter' }).tap();
  await p.waitForTimeout(1200);
  const res = await p.evaluate(() => window.__writes.filter((a) => a[0] === 0x04).pop());
  check(res && res[1] === 100 && /10\.0\s*\/ 10\.0/.test(await p.locator('.setpoint').innerText()), 'Résistance : plafonnée à 10 / 10, acceptée');
  check(!(await p.locator('.gears').isVisible()), 'pas de vitesses en mode Résistance');
  await p.getByRole('tab', { name: 'ERG' }).click();
  await p.waitForTimeout(1500);
  check(/150\s*W/.test(await p.locator('.metrics').innerText()), 'ERG 150 W tenu');
  check(!(await p.locator('.gears').isVisible()), 'pas de vitesses en ERG');
  check(await allOk(), 'aucune commande refusée par le trainer');
  await p.evaluate(() => window.__drop());
  await p.waitForTimeout(1500);
  // reconnexion automatique (quelques secondes ; plus si la 3D en plein écran charge la machine de test)
  await p.waitForFunction(() => document.querySelector('.device')?.innerText.includes('Connecté') && (window.__writes.slice(-1)[0] || [])[0] === 0x05, null, { timeout: 20_000 }).catch(() => {});
  const after = await p.evaluate(() => window.__writes.slice(-1)[0]);
  check((await p.locator('.device').first().innerText()).includes('Connecté') && after[0] === 0x05, 'reconnexion + consigne ERG réappliquée');
  const diag = await p.evaluate(() => document.querySelector('.log')?.textContent || '');
  check(!/already in progress|non standard|erreur vide/.test(diag), 'aucune opération GATT simultanée ni erreur dans le journal');
  check((await p.locator('.quests .done').count()) >= 4, 'quêtes débloquées');
  check(errors.length === 0, `aucune erreur JavaScript ${errors.join(' ')}`);
  if (dir) await p.screenshot({ path: `${dir}/bluefy-${mode}.png` });
  await b.close();
}

module.exports = { fake, IPAD_UA };

if (require.main === module) {
  (async () => {
    await run('normal', process.argv[2]);
    await run('no-adv', process.argv[2]);
  })();
}
