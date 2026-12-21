import {
  dirname,
  resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';

const here = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: resolve(
    here,
    'src/renderer',
  ),
  base: './', // file:// requires relative asset paths under Electron
  plugins: [solid()],
  build: {
    outDir: resolve(
      here,
      'dist/renderer',
    ),
    emptyOutDir: true,
    target: 'chrome130',
    sourcemap: true,
  },
  resolve: {
    alias: {
      '@': resolve(
        here,
        'src',
      ),
    },
  },
});
