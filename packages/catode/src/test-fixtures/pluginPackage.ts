import {
  mkdir,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';

/** Writes an installable plugin package to `<root>/<packageName>` and returns that directory. */
export async function writePackage(
  root: string,
  packageName: string,
  source: string,
  hostRange = '*',
): Promise<string> {
  const dir = join(
    root,
    packageName,
  );
  await mkdir(
    dir,
    { recursive: true },
  );
  await writeFile(
    join(
      dir,
      'package.json',
    ),
    JSON.stringify({
      name: packageName,
      version: '1.2.3',
      type: 'module',
      main: 'index.js',
      peerDependencies: { '@catode/catode': hostRange },
    }),
  );
  await writeFile(
    join(
      dir,
      'index.js',
    ),
    source,
  );
  return dir;
}
