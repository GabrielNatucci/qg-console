import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [sveltekit()],
  ssr: { external: ['@qg/core', '@qg/core/icons', '@qg/core/appearance'] },
  test: {
    name: 'web',
    include: ['src/**/*.test.ts'],
    environment: 'node'
  }
});
