import { defineConfig } from 'tsup';

export default defineConfig([
  // Electron main + preload. `electron` must stay external: bundling it inlines the npm shim
  // instead of leaving require('electron') for Electron's runtime.
  {
    entry: [
      'src/main.ts',
      'src/preload.ts',
    ],
    format: ['cjs'],
    outDir: 'dist',
    target: 'node22',
    sourcemap: true,
    clean: false,
    splitting: false,
    dts: false,
    external: [
      'electron',
      'ws',
    ],
    outExtension: () => ({ js: '.cjs' }),
  },
  // The Node-side entry: a catode plugin that starts Electron on dist/main.cjs.
  {
    entry: ['plugin/plugin.ts'],
    format: ['esm'],
    outDir: 'dist',
    target: 'node22',
    sourcemap: true,
    clean: false,
    dts: false,
    tsconfig: 'tsconfig.plugin.json',
  },
]);
