/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/** Version affichée dans l'app : version du paquet + commit + date du build. */
function appVersion(): string {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
  let sha = process.env.WORKERS_CI_COMMIT_SHA?.slice(0, 7) ?? '';
  if (!sha) {
    try {
      sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {
      sha = 'local';
    }
  }
  const date = new Date().toISOString().slice(0, 16).replace('T', ' ');
  return `${pkg.version} · ${sha} · ${date} UTC`;
}

// `npm run dev:lan` sert l'app en HTTPS sur le réseau local : Web Bluetooth
// exige un contexte sécurisé, et l'iPad (Bluefy) n'est pas sur « localhost ».
export default defineConfig(({ mode }) => ({
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  // Chemins relatifs : l'app marche aussi servie depuis un sous-dossier.
  base: './',
  plugins: [react(), ...(mode === 'lan' ? [basicSsl()] : [])],
  // En développement, /api (Strava, sorties en ligne) va au Worker local : `npm run dev:worker`.
  server: { proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true, changeOrigin: true } } },
  test: { environment: 'node' },
}));
