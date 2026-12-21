import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { installKeyNav } from './keyNav';

installKeyNav();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Installation comme une app et ouverture hors ligne (version publiée seulement).
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    const v = encodeURIComponent(__APP_VERSION__.split(' · ').slice(1).join('-').replace(/[^\w-]/g, ''));
    navigator.serviceWorker
      .register(`./sw.js?v=${v}`)
      .then((r) => r.update())
      .catch(() => undefined);
    // Range les fichiers de l'app (empreintes dans le nom) pour l'ouverture hors ligne, y compris
    // ceux déjà chargés avant que le service worker prenne la main, et la 3D chargée plus tard.
    const keep = () => {
      if (!('caches' in window)) return;
      const urls = performance
        .getEntriesByType('resource')
        .map((e) => e.name)
        .filter((u) => u.startsWith(location.origin) && u.includes('/assets/'));
      caches.open(`bikecake-${decodeURIComponent(v)}`).then((c) => Promise.all(urls.map((u) => c.match(u).then((hit) => (hit ? undefined : c.add(u)))))).catch(() => undefined);
    };
    navigator.serviceWorker.ready.then(keep).catch(() => undefined);
    setTimeout(keep, 10_000);
    setTimeout(keep, 30_000);
  });
}
