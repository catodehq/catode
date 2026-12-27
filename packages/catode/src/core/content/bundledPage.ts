import { join } from 'node:path';
import { findHostRoot } from '@/core/installedPlugins/host';

/** Where the build puts the page of a bundled plugin: `dist/pages/<plugin>` of this package. */
export async function bundledPageDirectory(plugin: string): Promise<string> {
  return join(
    await findHostRoot(),
    'dist',
    'pages',
    plugin,
  );
}
