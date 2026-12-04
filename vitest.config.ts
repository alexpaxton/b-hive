import { defineConfig } from 'vitest/config';

// Kept apart from vite.config.ts so the PWA plugin does not run during unit tests.
export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
  },
});
