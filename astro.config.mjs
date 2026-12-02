import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';

export default defineConfig({
  site: 'https://shubhamtatvamasi.com',
  base: '/glimmerwing',
  output: 'static',
  integrations: [svelte()],
  vite: {
    build: {
      target: 'es2022',
    },
  },
});
