import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://noeticfield.github.io',
  output: 'static',
  build: {
    assets: '_astro',
  },
});
