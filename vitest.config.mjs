import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.{test,spec}.{js,mjs}'],
    coverage: {
      provider: 'v8',
      include: ['DOM.js', 'BaseApp/**/*.js', 'Helper/**/*.js'],
      reporter: ['text', 'text-summary'],
    },
  },
});
