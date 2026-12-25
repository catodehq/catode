import { defineConfig } from 'tsup';

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/main.ts',
    'src/testing.ts',
  ],
  format: ['esm'],
  outDir: 'dist',
  target: 'node22',
  sourcemap: true,
  clean: true,
  splitting: true,
  // Keeps this import in dist/index.d.ts, so whoever loads the main entry's types loads the wire entry's too.
  external: ['@catode/catode/wire'],
  dts: {
    entry: [
      'src/index.ts',
      'src/testing.ts',
      'src/wire.ts',
    ],
  },
  tsconfig: 'tsconfig.json',
});
