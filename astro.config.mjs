import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import offline from './integrations/offline.mjs';

// Cloudflare sets this while it builds. It's missing on your own computer.
const branch = process.env.WORKERS_CI_BRANCH;

export default defineConfig({
  site: 'https://shufflenook.com',
  trailingSlash: 'never',
  build: {
    format: 'file', // /solitaire rather than /solitaire/
    inlineStylesheets: 'always', // keeps saved blog posts complete offline
  },
  vite: {
    define: { __PREVIEW__: JSON.stringify(!!branch && branch !== 'main') },
    // Keeps scripts in files of their own, so the security policy can refuse any that are inline
    build: { assetsInlineLimit: 0 },
  },
  integrations: [sitemap(), offline()],
});
