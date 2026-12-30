import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import offline from './integrations/offline.mjs';

export default defineConfig({
  site: 'https://shufflenook.com',
  trailingSlash: 'never',
  build: {
    format: 'file', // /solitaire rather than /solitaire/
    inlineStylesheets: 'always', // keeps saved blog posts complete offline
  },
  integrations: [sitemap(), offline()],
});
