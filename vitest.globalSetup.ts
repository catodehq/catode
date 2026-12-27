import { fileURLToPath } from 'node:url';
import { build } from 'vite';

// A bundled plugin serves its page from dist/pages, and a gateway does not start without it.
export default async function buildPages(): Promise<void> {
  await build({
    configFile: fileURLToPath(new URL(
      './packages/catode/vite.pages.config.ts',
      import.meta.url,
    )),
    logLevel: 'warn',
  });
}
