import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    // A developer who also has catode installed must not have tests read that installation.
    env: { CATODE_HOME: '' },
    globalSetup: './vitest.globalSetup.ts',
  },
});
