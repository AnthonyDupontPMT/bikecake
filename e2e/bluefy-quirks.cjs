// Imite les défauts connus de Bluefy (iPad) et déroule le parcours complet avec un faux D100.
// Lancer `npm run dev` puis `node e2e/bluefy-quirks.cjs [dossier-captures]`.
const { chromium } = require('playwright');

const fake = (mode) => {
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
  const cp = new Ch(null, (a) => {
    if (a[0] === 0x05) ergW = a[1] | (a[2] << 8);
    if (a[0] === 0x11) { ergW = null; grade = new DataView(Uint8Array.from(a).buffer).getInt16(3, true) / 100; }
    setTimeout(() => cp.push([0x80, a[0], 0x01]), 20);
  });
  const bike = new Ch();
  const enc = (s) => [...new TextEncoder().encode(s)];
  const ftms = new Map([[0x2acc, new Ch([0x02,0x40,0,0,0x0c,0x20,0,0])],[0x2ad8, new Ch([0,0,0xd0,0x07,1,0])],[0x2ad2, bike],[0x2ad9, cp],[0x2ada, new Ch()]]);
  const dis = new Map([[0x2a29, new Ch(enc('Decathlon'))],[0x2a24, new Ch(enc('D100'))]]);
  const svc = (m) => ({ getCharacteristic: (u) => gatt(async () => { const c = m.get(sh(u)); if (!c) throw { message: 'No Characteristics matching UUID' }; return c; }) });
  const services = new Map([[0x1826, svc(ftms)], [0x180a, svc(dis)]]);
  const device = new EventTarget(); device.name = 'Van Rysel D100'; // pas de device.id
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
    const p = Math.round(ergW ?? (170 + grade * 20));
    const speed = Math.round((32 - grade) * 100), cad = 2 * 88, hr = 125;
    bike.push([0x44, 0x02, speed & 255, speed >> 8, cad & 255, cad >> 8, p & 255, p >> 8, hr]);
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
    await p.getByRole('button', { name: 'Tous les appareils' }).click();
  }
  await p.waitForTimeout(2500);
  const card = await p.locator('.device').first().innerText();
  check(card.includes('Connecté') && card.includes('Decathlon D100'), 'trainer connecté, infos lues');
  check(await p.evaluate(() => window.__violations.length === 0), 'aucune option refusée par Bluefy (UUID numérique, namePrefix)');
  const m = await p.locator('.metrics').innerText();
  check(/170\s*W/.test(m) && /88\s*rpm/.test(m), 'mesures affichées');
  await p.getByRole('tab', { name: 'Pente' }).click();
  for (let i = 0; i < 10; i++) await p.getByRole('button', { name: 'Augmenter' }).tap();
  await p.waitForTimeout(1500);
  const w = await p.evaluate(() => window.__writes);
  check(w.some((a) => a[0] === 0x11 && a[3] === 0xf4 && a[4] === 0x01), 'pente +5 % envoyée et acceptée');
  await p.getByRole('tab', { name: 'ERG' }).click();
  await p.waitForTimeout(1500);
  check(/150\s*W/.test(await p.locator('.metrics').innerText()), 'ERG 150 W tenu');
  await p.evaluate(() => window.__drop());
  await p.waitForTimeout(3500);
  const after = await p.evaluate(() => window.__writes.slice(-1)[0]);
  check((await p.locator('.device').first().innerText()).includes('Connecté') && after[0] === 0x05, 'reconnexion + consigne ERG réappliquée');
  const diag = await p.evaluate(() => document.querySelector('.log')?.textContent || '');
  check(!/already in progress|non standard|erreur vide/.test(diag), 'aucune opération GATT simultanée ni erreur dans le journal');
  check((await p.locator('.quests .done').count()) >= 4, 'quêtes débloquées');
  check(errors.length === 0, `aucune erreur JavaScript ${errors.join(' ')}`);
  if (dir) await p.screenshot({ path: `${dir}/bluefy-${mode}.png` });
  await b.close();
}

(async () => {
  await run('normal', process.argv[2]);
  await run('no-adv', process.argv[2]);
})();
