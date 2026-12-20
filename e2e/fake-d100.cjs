// Bout en bout : faux D100 FTMS injecté à la place de navigator.bluetooth.
// Lancer `npm run dev` puis `node e2e/fake-d100.cjs <dossier-captures>`.
const { nav } = require('./nav.cjs');
const { chromium } = require('playwright');
const fake = () => {
  try { if (!localStorage.getItem('bikecake.onboarded.v1')) localStorage.setItem('bikecake.onboarded.v1', '1'); } catch { /* rien */ }
  class Ch extends EventTarget {
    constructor(read, onWrite) { super(); this.read = read; this.onWrite = onWrite; }
    async readValue() { if (!this.read) throw new Error('nr'); return new DataView(Uint8Array.from(this.read).buffer); }
    async startNotifications() { this.on = true; return this; }
    async writeValueWithResponse(b) { const a = [...new Uint8Array(b.buffer ?? b)]; window.__writes.push(a); this.onWrite?.(a); }
    push(a) { if (!this.on) return; this.value = new DataView(Uint8Array.from(a).buffer); this.dispatchEvent(new Event('characteristicvaluechanged')); }
  }
  window.__writes = [];
  let ergW = null, grade = 0;
  const cp = new Ch(null, (a) => {
    if (a[0] === 0x05) ergW = a[1] | (a[2] << 8);
    if (a[0] === 0x11) { ergW = null; grade = new DataView(Uint8Array.from(a).buffer).getInt16(3, true) / 100; }
    setTimeout(() => cp.push([0x80, a[0], 0x01]), 20);
  });
  const bike = new Ch();
  const enc = (s) => [...new TextEncoder().encode(s)];
  const ftms = new Map([[0x2acc, new Ch([0x02,0x40,0,0,0x0c,0x20,0,0])],[0x2ad8, new Ch([0,0,0xd0,0x07,1,0])],[0x2ad2, bike],[0x2ad9, cp],[0x2ada, new Ch()]]);
  const dis = new Map([[0x2a29, new Ch(enc('Decathlon'))],[0x2a24, new Ch(enc('D100'))],[0x2a26, new Ch(enc('1.2.3'))]]);
  const sh = (u) => (typeof u === 'string' ? parseInt(u.slice(4, 8), 16) : u);
  const svc = (m) => ({ async getCharacteristic(u) { const c = m.get(sh(u)); if (!c) throw new Error('nc'); return c; } });
  const services = new Map([[0x1826, svc(ftms)], [0x180a, svc(dis)]]);
  const device = new EventTarget(); device.name = 'Van Rysel D100';
  const server = { connected: false, async connect() { server.connected = true; return server; }, disconnect() { server.connected = false; device.dispatchEvent(new Event('gattserverdisconnected')); }, async getPrimaryService(u) { const s = services.get(sh(u)); if (!s) throw new Error('ns'); return s; } };
  device.gatt = server;
  window.__drop = () => server.disconnect();
  let t = 0;
  setInterval(() => {
    t++;
    const p = Math.round(ergW ?? (170 + grade * 20 + Math.sin(t / 6) * 10));
    const speed = Math.round((ergW ? 33 : 32 - grade * 1.5) * 100);
    const cad = 2 * (86 + (t % 5));
    const hr = 120 + (t % 3);
    // flags : vitesse + cadence (bit2) + puissance (bit6) + FC (bit9)
    bike.push([0x44, 0x02, speed & 255, speed >> 8, cad & 255, cad >> 8, p & 255, p >> 8, hr]);
  }, 250);
  Object.defineProperty(navigator, 'bluetooth', { value: { async requestDevice() { return device; } } });
};

(async () => {
  const dir = process.argv[2];
  const url = process.env.URL ?? 'http://localhost:5173/';
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1180, height: 820 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(fake);
  await p.goto(url);
  await p.getByRole('button', { name: 'Rechercher le trainer' }).click();
  await p.waitForTimeout(1500);
  await nav(p, 'Rouler');
  await p.getByRole('tab', { name: 'Pente' }).click();
  for (let i = 0; i < 12; i++) await p.keyboard.press('ArrowUp');
  await p.waitForTimeout(1500);
  const afterGrade = await p.evaluate(() => window.__writes);
  await p.getByRole('tab', { name: 'ERG' }).click();
  await p.waitForTimeout(800);
  await p.evaluate(() => window.__drop());
  await p.waitForTimeout(400);
  const during = await p.locator('.devices').innerText();
  await p.waitForTimeout(2500);
  const writes = await p.evaluate(() => window.__writes);
  await nav(p, 'Moi');
  await p.locator('.diag summary').click();
  if (dir) await p.screenshot({ path: dir + '/2-ftms-ipad.png', fullPage: true });
  console.log('writes after grade:', JSON.stringify(afterGrade));
  console.log('all writes:', JSON.stringify(writes));
  console.log('during drop:', during.replace(/\n+/g, ' | '));
  console.log(await p.locator('.metrics').innerText().then((t) => t.replace(/\n+/g, ' ')));
  console.log('errors:', errors);
  await b.close();
})();
