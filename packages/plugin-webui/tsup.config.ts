import { defineConfig } from 'tsup';

// The Node-side entry: a catode plugin that serves the vite build in dist/app.
export default defineConfig({
  entry: ['plugin/plugin.ts'],
  format: ['esm'],
  outDir: 'dist',
  target: 'node22',
  sourcemap: true,
  clean: false,
  dts: false,
  tsconfig: 'tsconfig.plugin.json',
});
