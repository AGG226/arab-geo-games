// Vite settings. https://vite.dev/config/
//
// The site has several HTML pages. Only the ones listed under "input" are part of the
// production build (`npm run build`); the developer pages (preview.html, globe-demo.html,
// engine-demo.html) still work with `npm run dev` but are not published.

import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { dataVersions } from './scripts/lib/data-versions.js';
import { worldFolder } from './scripts/lib/world-folder.js';

export default defineConfig({
  // Relative paths, so the built site works from any folder or domain
  base: './',
  plugins: [dataVersions(), worldFolder()],
  // Accounts need the server: while developing, /api goes to `npm run server` (see README)
  server: { proxy: { '/api': 'http://localhost:8788' } },
  build: {
    rollupOptions: {
      input: {
        home: resolve(import.meta.dirname, 'index.html'),
        choose: resolve(import.meta.dirname, 'choose.html'),
        play: resolve(import.meta.dirname, 'play.html'),
        about: resolve(import.meta.dirname, 'about.html'),
        howToPlay: resolve(import.meta.dirname, 'how-to-play.html'),
        privacy: resolve(import.meta.dirname, 'privacy.html'),
        credits: resolve(import.meta.dirname, 'credits.html'),
        account: resolve(import.meta.dirname, 'account.html'),
        locked: resolve(import.meta.dirname, 'locked.html'),
        admin: resolve(import.meta.dirname, 'admin.html'),
        adminCities: resolve(import.meta.dirname, 'admin-cities.html'),
        setup: resolve(import.meta.dirname, 'setup.html'),
      },
    },
  },
});
