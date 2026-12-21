import { defineConfig } from 'vite';
import { discovery, inlineStyles, siteConfig } from './build/plugins.js';

export default defineConfig({
  plugins: [siteConfig, discovery, inlineStyles],
  preview: { allowedHosts: ['.local'] }, // open on a phone by the computer's name (npm run preview:lan)
  build: {
    modulePreload: { polyfill: false },
    rollupOptions: { input: ['index.html', 'agendar.html', '404.html'] },
  },
});
