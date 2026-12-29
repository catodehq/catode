import { defineConfig } from 'tsup';

// The Node-side entry of the catode plugin, which serves the site in dist/plugin/site.
export default defineConfig({
  entry: ['plugin/plugin.ts'],
  format: ['esm'],
  outDir: 'dist/plugin',
  target: 'node22',
  clean: false,
  dts: false,
  tsconfig: 'tsconfig.node.json',
  external: ['@catode/catode'],
  // Everything else goes into the file, so the package installs on a machine without internet.
  noExternal: ['sirv'],
});
