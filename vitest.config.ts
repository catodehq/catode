import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  // A developer who also has catode installed must not have tests read that installation.
  test: {
    env: { CATODE_HOME: '' },
    globalSetup: './vitest.globalSetup.ts',
  },
});
