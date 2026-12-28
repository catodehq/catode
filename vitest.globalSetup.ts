import { buildPages } from './packages/catode/scripts/build-pages.ts';

// A bundled plugin serves its page from dist/pages, and a gateway does not start without it.
export default async function setup(): Promise<void> {
  await buildPages('warn');
}
