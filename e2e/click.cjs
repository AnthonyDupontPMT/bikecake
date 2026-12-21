// Zwift Click : faux Click v1 et v2 (protocole réel : « RideOn », trames 0x37 / 0x23) branchés en
// Web Bluetooth ; + et − passent les vitesses. Lancer `npm run dev` puis `node e2e/click.cjs`.
const { waitConnected, nav } = require('./nav.cjs');
const { chromium } = require('playwright');
const { fake, IPAD_UA } = require('./bluefy-quirks.cjs');

const URL0 = process.env.URL ?? 'http://localhost:5173/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [click] ${label}`); if (!cond) process.exitCode = 1; };

const fakeClick = (version) => {
  const ZS = '00000001-19ca-4651-86e5-fa29dcdd09d1', RS = '0000fc82-0000-1000-8000-00805f9b34fb';
  const IDS = { async: '00000002-19ca-4651-86e5-fa29dcdd09d1', rx: '00000003-19ca-4651-86e5-fa29dcdd09d1', tx: '00000004-19ca-4651-86e5-fa29dcdd09d1' };
  const RIDE_ON = [0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e];
  class Ch extends EventTarget {
    async startNotifications() { this.on = true; return this; }
    push(a) { if (!this.on) return; this.value = new DataView(Uint8Array.from(a).buffer); this.dispatchEvent(new Event('characteristicvaluechanged')); }
  }
  const chars = { async: new Ch(), rx: new Ch(), tx: new Ch() };
  window.__clickWrites = [];
  chars.rx.writeValueWithoutResponse = async (b) => {
    const a = [...new Uint8Array(b.buffer ?? b)];
    window.__clickWrites.push(a);
    if (a.length === 6 && a.every((x, i) => x === RIDE_ON[i])) setTimeout(() => chars.tx.push([...RIDE_ON, version, 0x03]), 20);
  };
  const varint = (n) => { const o = []; do { let x = n % 128; n = Math.floor(n / 128); if (n > 0) x |= 0x80; o.push(x); } while (n > 0); return o; };
  const frame = (plus, minus) => version === 1
    ? [0x37, ...(plus ? [] : [0x08, 0x01]), ...(minus ? [] : [0x10, 0x01])]
    : [0x23, 0x08, ...varint((0xffffffff ^ ((plus ? 0x1000 : 0) | (minus ? 0x100 : 0))) >>> 0)];
  // v2 : un bouton de navigation (masque RideButtonMask : flèches 0x1–0x8, A 0x10, B 0x20, Y 0x40, Z 0x80)
  window.__clickNav = (mask) => {
    chars.async.push([0x23, 0x08, ...varint((0xffffffff ^ mask) >>> 0)]);
    setTimeout(() => chars.async.push(frame(false, false)), 60);
  };
  window.__clickPress = (btn) => {
    chars.async.push(frame(btn === '+', btn === '-'));
    setTimeout(() => chars.async.push(frame(false, false)), 60);
  };
  const service = { getCharacteristic: async (id) => chars[Object.keys(IDS).find((k) => IDS[k] === id)] };
  const device = new EventTarget();
  device.name = version === 1 ? 'Zwift Click' : 'Zwift Click V2';
  const server = { connected: false, async connect() { server.connected = true; return server; }, disconnect() {},
    async getPrimaryService(u) { if ((version === 1 && u === ZS) || (version === 2 && u === RS)) return service; throw { message: 'No Services matching UUID' }; } };
  device.gatt = server;
  const real = navigator.bluetooth.requestDevice.bind(navigator.bluetooth);
  navigator.bluetooth.requestDevice = async (o) => {
    const all = JSON.stringify(o);
    if (all.includes('19ca-4651')) return device;
    return real(o);
  };
};

async function run(version) {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1180, height: 820 }, userAgent: IPAD_UA });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(fake, 'normal');
  await p.addInitScript(fakeClick, version);
  await p.goto(URL0);
  await p.getByRole('button', { name: 'Rechercher le trainer' }).click();
  await waitConnected(p);
  await p.getByRole('button', { name: 'Connecter le Click' }).click();
  await p.waitForTimeout(800);
  const card = p.locator('.device', { hasText: 'Zwift Click' });
  check(/Connecté/.test(await card.innerText()) && new RegExp(`Click v${version}`).test(await card.innerText()), `v${version} : Click connecté et reconnu`);
  check(JSON.stringify(await p.evaluate(() => window.__clickWrites)) === JSON.stringify([[0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e]]), `v${version} : poignée de main « RideOn » envoyée`);
  const lastSim = () => p.evaluate(() => { const w = window.__writes.filter((a) => a[0] === 0x11).pop(); return w && new DataView(Uint8Array.from(w).buffer).getInt16(3, true) / 100; });
  for (let i = 0; i < 3; i++) { await p.evaluate(() => window.__clickPress('+')); await p.waitForTimeout(250); }
  await p.waitForTimeout(800);
  check(/15\s*\/ 24/.test(await p.locator('.gears').innerText()), `v${version} : 3 × + sur le Click → vitesse 15`);
  check((await lastSim()) === 3, `v${version} : le trainer reçoit la pente ressentie +3 %`);
  await p.evaluate(() => window.__clickPress('-'));
  await p.waitForTimeout(800);
  check(/14\s*\/ 24/.test(await p.locator('.gears').innerText()), `v${version} : − sur le Click → vitesse 14`);
  check(/3 appuis|4 appuis/.test(await card.innerText()), `v${version} : appuis comptés dans la carte`);
  // En ERG, + / − règlent les watts
  await p.getByRole('tab', { name: 'ERG' }).click();
  await p.waitForTimeout(600);
  await p.evaluate(() => window.__clickPress('+'));
  await p.waitForTimeout(800);
  check(/155\s*W/.test(await p.locator('.setpoint').innerText()), `v${version} : en ERG, + sur le Click → 155 W`);
  check((await p.locator('.quests .done').allTextContents()).join(' ').includes('Déclic'), `v${version} : quête « Déclic »`);
  if (version === 2) {
    // Naviguer dans l'app avec les flèches et les boutons du Click v2
    const NAV = { left: 0x1, up: 0x2, right: 0x4, down: 0x8, a: 0x10, b: 0x20, y: 0x40 };
    const press = async (k) => { await p.evaluate((m) => window.__clickNav(m), NAV[k]); await p.waitForTimeout(250); };
    await nav(p, 'Accueil');
    await press('y');
    const focused = () => p.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim().slice(0, 40));
    check((await focused()) === 'Accueil' && await p.evaluate(() => document.documentElement.classList.contains('kbd-nav')), 'v2 : Y → le menu principal (Accueil) est sélectionné, anneau visible');
    await press('down');
    check((await focused()) === 'Garage', 'v2 : flèche ↓ → Garage sélectionné');
    await press('a');
    await p.waitForTimeout(400);
    check(await p.locator('section.screen[aria-label="Garage"]').isVisible(), 'v2 : A → écran Garage ouvert');
    await press('up');
    check((await focused()) === 'Accueil', 'v2 : flèche ↑ → retour sur Accueil');
    await press('a');
    await p.waitForTimeout(400);
    await press('right');
    const f1 = await focused();
    check(!!f1 && f1 !== 'Accueil', `v2 : flèche → entre dans l’écran (« ${f1} »)`);
    // Dans une fenêtre : B ferme / revient
    await p.getByRole('button', { name: /Réglages/ }).first().click().catch(() => {});
    await p.waitForTimeout(400);
    const dlg = p.locator('[aria-modal="true"]');
    if (await dlg.count()) {
      await press('b');
      await p.waitForTimeout(400);
      check(!(await dlg.count()), 'v2 : B → la fenêtre ouverte se ferme');
    }
  }
  check(errors.length === 0, `v${version} : aucune erreur JavaScript ${errors.join(' ')}`);
  await b.close();
}

(async () => {
  await run(1);
  await run(2);
})();
