import { defineConfig } from 'tsup';

// `electron` must stay external — bundling it inlines the npm shim instead of leaving require('electron') for Electron's runtime.
export default defineConfig({
  entry: [
    'src/main.ts',
    'src/preload.ts',
  ],
  format: ['cjs'],
  outDir: 'dist',
  target: 'node22',
  sourcemap: true,
  clean: true,
  splitting: false,
  dts: false,
  external: [
    'electron',
    'ws',
  ],
  outExtension: () => ({ js: '.cjs' }),
});
