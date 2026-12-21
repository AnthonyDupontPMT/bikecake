// Module 3D introuvable ou réseau capricieux (le « Importing a module script failed. » de l'iPhone) :
// nouvelle tentative automatique, rechargement unique, bouton « Réessayer », et serveur qui répond 404
// (pas la page de l'app) pour un ancien fichier. Lancer `npm run build`, puis `npm run dev:worker:test`.
const { chromium } = require('playwright');
const { nav, passLoading } = require('./nav.cjs');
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

  // 3. La 3D fait partie du code principal : aucun module 3D chargé à part (Safari garde un import raté en mémoire)
  // Scénario d'un iPhone : on roule, la page recharge (le service worker la contrôle alors), on change de route
  {
    const ctx = await b.newContext({ viewport: { width: 1180, height: 820 } });
    await ctx.addInitScript(() => localStorage.setItem('bikecake.quality.v1', 'low'));
    const p = await ctx.newPage();
    await p.addInitScript(fake, 'normal');
    const scripts = [];
    p.on('request', (r) => r.resourceType() === 'script' && scripts.push(new URL(r.url()).pathname));
    await p.goto(WR);
    await p.evaluate(() => navigator.serviceWorker.ready);
    await nav(p, 'Rouler');
    check(await loaded(p), 'première sortie : la 3D s’affiche');
    check(!scripts.some((u) => /world3d|rider3d|garage3d/.test(u)), `aucun module 3D séparé (${[...new Set(scripts)].join(', ')})`);
    await p.reload();
    await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15_000 }).catch(() => {});
    await nav(p, 'Balade');
    await p.locator('.screen[aria-label="Départ"] li', { hasText: 'Col du Belvédère' }).getByRole('button', { name: /Partir d’ici/ }).click();
    await passLoading(p);
    check(await loaded(p), 'après rechargement (service worker), autre route : la 3D s’affiche');
    await nav(p, 'Balade');
    await p.locator('.screen[aria-label="Départ"] li', { hasText: 'Les Quais' }).getByRole('button', { name: /Partir d’ici/ }).click();
    await passLoading(p);
    check(await loaded(p) && !(await p.locator('.world-msg.failed').count()), 'troisième route : toujours la 3D');
    await ctx.close();
  }

  // 4. Réparation : effacer les copies hors ligne et le service worker, puis recharger
  {
    const ctx = await b.newContext();
    const p = await ctx.newPage();
    await p.goto(WR);
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload();
    await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15_000 }).catch(() => {});
    const before = await p.evaluate(async () => ({ caches: (await caches.keys()).length, sw: (await navigator.serviceWorker.getRegistrations()).length }));
    await p.evaluate(async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== 'bikecake-dem').map((k) => caches.delete(k)));
      await Promise.all((await navigator.serviceWorker.getRegistrations()).map((r) => r.unregister()));
    });
    const after = await p.evaluate(async () => ({ caches: (await caches.keys()).length, sw: (await navigator.serviceWorker.getRegistrations()).length }));
    check(before.caches >= 1 && before.sw === 1 && after.caches === 0 && after.sw === 0, `copies hors ligne effaçables (${JSON.stringify(before)} → ${JSON.stringify(after)})`);
    await ctx.close();
  }
  await b.close();
})();
