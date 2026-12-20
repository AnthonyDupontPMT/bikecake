// Module 3D introuvable ou réseau capricieux (le « Importing a module script failed. » de l'iPhone) :
// nouvelle tentative automatique, rechargement unique, bouton « Réessayer », et serveur qui répond 404
// (pas la page de l'app) pour un ancien fichier. Lancer `npm run build`, puis `npm run dev:worker:test`.
const { chromium } = require('playwright');
const { nav } = require('./nav.cjs');
const { fake } = require('./bluefy-quirks.cjs');

const WR = process.env.WORKER_URL ?? 'http://localhost:8787/';
const check = (cond, label) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} [module 3D] ${label}`); if (!cond) process.exitCode = 1; };
const loaded = (p) => p.waitForFunction(() => document.querySelector('.world') && !document.querySelector('.world .world-msg'), null, { timeout: 90_000 }).then(() => true, () => false);

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  // 1. Le serveur : ancien fichier → 404 (et pas la page HTML en 200)
  {
    const ctx = await b.newContext();
    const p = await ctx.newPage();
    await p.goto(WR);
    const r = await p.evaluate(async () => {
      const res = await fetch('/assets/world3d-ANCIENNE-VERSION.js', { cache: 'no-store' });
      return { status: res.status, type: res.headers.get('content-type') };
    });
    check(r.status === 404 && !/html/.test(r.type ?? ''), `ancien fichier /assets/ : ${r.status} ${r.type}`);
    const ok = await p.evaluate(async () => {
      const src = [...document.scripts].map((s) => s.src).find((s) => s.includes('/assets/'));
      const res = await fetch(src);
      return res.status;
    });
    check(ok === 200, 'fichier actuel /assets/ : 200');
    await ctx.close();
  }

  // 2. Le service worker ne garde ni ne ressert une page HTML rangée sous /assets/
  {
    const ctx = await b.newContext();
    const p = await ctx.newPage();
    await p.goto(WR);
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload();
    await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15_000 });
    const res = await p.evaluate(async () => {
      const name = (await caches.keys()).find((k) => k !== 'bikecake-dem');
      const c = await caches.open(name);
      const url = new URL('/assets/world3d-EMPOISONNE.js', location.href).href;
      await c.put(url, new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }));
      const r = await fetch(url);
      await new Promise((ok) => setTimeout(ok, 300));
      return { status: r.status, type: r.headers.get('content-type'), still: Boolean(await c.match(url)) };
    });
    check(res.status === 404 && !res.still, `service worker : fausse copie HTML ignorée et effacée (${res.status}, encore en cache : ${res.still})`);
    await ctx.close();
  }

  // 3. Un échec réseau sur le module 3D : nouvelle tentative, sans rechargement ni message d'erreur
  {
    const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, serviceWorkers: 'block' });
    const p = await ctx.newPage();
    await p.addInitScript(fake, 'normal');
    let fails = 1, navs = 0;
    p.on('framenavigated', (f) => f === p.mainFrame() && navs++);
    await p.route(/\/assets\/world3d-[^/]+\.js$/, (r) => (fails-- > 0 ? r.abort() : r.continue()));
    await p.goto(WR);
    await nav(p, 'Rouler');
    check(await loaded(p), 'un échec puis réussite : la 3D s’affiche');
    check(navs === 1, `aucun rechargement de page (${navs} navigation)`);
    await ctx.close();
  }

  // 4. Échecs répétés : un seul rechargement automatique, puis message avec « Réessayer » qui marche
  {
    const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, serviceWorkers: 'block' });
    const p = await ctx.newPage();
    await p.addInitScript(fake, 'normal');
    let blocked = true, navs = 0;
    p.on('framenavigated', (f) => f === p.mainFrame() && navs++);
    await p.route(/\/assets\/world3d-[^/]+\.js$/, (r) => (blocked ? r.abort() : r.continue()));
    await p.goto(WR);
    await nav(p, 'Rouler');
    await p.waitForFunction(() => document.querySelector('.world-msg.failed'), null, { timeout: 60_000 }).catch(() => {});
    if (navs > 1 && !(await p.locator('.world-msg.failed').count())) {
      // après le rechargement, l'app rouvre l'accueil : on retourne sur Rouler
      await nav(p, 'Rouler');
      await p.waitForFunction(() => document.querySelector('.world-msg.failed'), null, { timeout: 60_000 }).catch(() => {});
    }
    check(navs === 2, `un seul rechargement automatique (${navs} navigations)`);
    const btn = p.locator('.world-msg.failed').getByRole('button', { name: 'Réessayer' });
    check(await btn.isVisible(), 'message d’erreur avec un bouton « Réessayer »');
    blocked = false;
    await btn.click();
    await p.waitForTimeout(500);
    if (navs === 2 && !(await p.locator('.world').count())) await nav(p, 'Rouler');
    check(await loaded(p), `« Réessayer » : la 3D s’affiche (${navs} navigations)`);
    await ctx.close();
  }

  // 5. Pendant une sortie (trainer connecté, ici le mode démo), jamais de rechargement automatique
  {
    const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, serviceWorkers: 'block' });
    const p = await ctx.newPage();
    await p.addInitScript(fake, 'normal');
    let navs = 0, connected = false;
    p.on('framenavigated', (f) => f === p.mainFrame() && navs++);
    // la 3D se prépare dès l'ouverture : on retient sa réponse jusqu'à ce que le trainer soit connecté
    await p.route(/\/assets\/world3d-[^/]+\.js$/, async (r) => {
      while (!connected) await new Promise((ok) => setTimeout(ok, 200));
      await r.abort();
    });
    await p.goto(WR);
    await p.getByRole('button', { name: 'Mode démo' }).first().click();
    await p.waitForFunction(() => document.querySelector('.device')?.innerText.includes('Connecté'), null, { timeout: 15_000 }).catch(() => {});
    connected = true;
    await nav(p, 'Rouler');
    await p.waitForFunction(() => document.querySelector('.world-msg.failed'), null, { timeout: 60_000 }).catch(() => {});
    check(navs === 1 && (await p.locator('.world-msg.failed').count()) === 1, `trainer connecté : message affiché, pas de rechargement (${navs} navigation)`);
    await ctx.close();
  }
  await b.close();
})();
