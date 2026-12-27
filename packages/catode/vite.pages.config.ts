import {
  dirname,
  resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';

const here = dirname(fileURLToPath(import.meta.url));

// The page of the notifications plugin's layers, built to where the plugin serves it from.
export default defineConfig({
  root: resolve(
    here,
    'src/plugins/notifications/page',
  ),
  base: './',
  plugins: [solid()],
  build: {
    outDir: resolve(
      here,
      'dist/pages/notifications',
    ),
    emptyOutDir: true,
    target: 'chrome130',
  },
});
