import {
  configDefaults,
  defineConfig,
} from 'vitest/config';

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    // The docs have their own dependencies, and run their tests themselves.
    exclude: [
      ...configDefaults.exclude,
      'docs/**',
    ],
    // A developer who also has catode installed must not have tests read that installation.
    env: { CATODE_HOME: '' },
    globalSetup: './vitest.globalSetup.ts',
  },
});
