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
  dts: {
    entry: [
      'src/index.ts',
      'src/testing.ts',
      'src/wire.ts',
    ],
  },
  tsconfig: 'tsconfig.json',
});
