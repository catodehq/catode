import {
  access,
  readdir,
} from 'node:fs/promises';
import {
  dirname,
  join,
  resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import type { LogLevel } from 'vite';
import solid from 'vite-plugin-solid';

const packageRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..',
);
const pluginsDirectory = join(
  packageRoot,
  'src',
  'plugins',
);

async function pluginsWithPage(): Promise<string[]> {
  const entries = await readdir(
    pluginsDirectory,
    { withFileTypes: true },
  );
  const found = await Promise.all(entries
    .filter((entry) => entry.isDirectory())
    .map(async ({ name }) => {
      const hasPage = await access(join(
        pluginsDirectory,
        name,
        'page',
        'index.html',
      )).then(
        () => true,
        () => false,
      );
      return hasPage ? [name] : [];
    }));
  return found.flat();
}

/**
 * Builds the page of every bundled plugin that has one: `src/plugins/<plugin>/page/index.html`
 * and what it loads, to `dist/pages/<plugin>`, where the plugin serves it from.
 */
export async function buildPages(logLevel: LogLevel = 'info'): Promise<void> {
  for (const plugin of await pluginsWithPage()) {
    await build({
      configFile: false,
      logLevel,
      root: join(
        pluginsDirectory,
        plugin,
        'page',
      ),
      base: './',
      plugins: [solid()],
      build: {
        outDir: join(
          packageRoot,
          'dist',
          'pages',
          plugin,
        ),
        emptyOutDir: true,
        target: 'chrome130',
      },
    });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildPages();
}
