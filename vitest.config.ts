import { defineConfig } from 'vitest/config';

// Run every package's tests in one command. Per-project `test` options are NOT
// inherited — each package keeps its own vitest.config.ts.
export default defineConfig({
  test: {
    projects: [
      'packages/shared/vitest.config.ts',
      'packages/tokens/vitest.config.ts',
      'apps/api/vitest.config.ts',
      'apps/web/vitest.config.ts',
    ],
  },
});
