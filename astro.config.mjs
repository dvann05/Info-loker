// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  site: 'https://infolokerkita.web.id',
  trailingSlash: 'always',
  build: {
    inlineStylesheets: 'always',
  },
});
