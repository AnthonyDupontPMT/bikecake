/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev:lan` sert l'app en HTTPS sur le réseau local : Web Bluetooth
// exige un contexte sécurisé, et l'iPad (Bluefy) n'est pas sur « localhost ».
export default defineConfig(({ mode }) => ({
  // Chemins relatifs : l'app marche aussi servie depuis un sous-dossier.
  base: './',
  plugins: [react(), ...(mode === 'lan' ? [basicSsl()] : [])],
  test: { environment: 'node' },
}));
