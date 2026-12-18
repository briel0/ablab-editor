import { defineConfig } from 'vitest/config'

// Unit tests for logic that runs without a browser (saved format, runtime).
// Tests live in tests/ (outside src, so the app's tsc build ignores them).
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
  },
})
