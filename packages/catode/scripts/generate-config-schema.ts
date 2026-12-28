import { existsSync } from 'node:fs';
import {
  readdir,
  writeFile,
} from 'node:fs/promises';
import {
  dirname,
  join,
  resolve,
} from 'node:path';
import {
  fileURLToPath,
  pathToFileURL,
} from 'node:url';
import type { ZodType } from 'zod';
import { buildJsonSchema } from '../src/core/config/buildJsonSchema.ts';
import { createError } from '../src/lib/errors/errors.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(
  here,
  '..',
  'config.schema.json',
);
const pluginsDir = resolve(
  here,
  '..',
  'src',
  'plugins',
);

// A plugin's folder is named after the plugin, and its config schema is the one export of `configSchema.ts` named `…ConfigSchema`.
async function configSchemaOf(plugin: string): Promise<ZodType<unknown> | undefined> {
  const file = join(
    pluginsDir,
    plugin,
    'configSchema.ts',
  );
  if (!existsSync(file)) {
    return undefined;
  }
  const exports = await import(pathToFileURL(file).href) as Record<string, ZodType<unknown>>;
  const names = Object.keys(exports).filter((name) => name.endsWith('ConfigSchema'));
  if (names.length !== 1) {
    throw createError({
      name: 'ConfigSchemaExportError',
      component: 'config',
      message: `${file} must have exactly one export named …ConfigSchema; found ${names.length}`,
      metadata: {
        plugin,
        names,
      },
    });
  }
  return exports[names[0]!];
}

const plugins = (await readdir(
  pluginsDir,
  { withFileTypes: true },
))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

const pluginSchemas = new Map<string, ZodType<unknown>>();
for (const plugin of plugins) {
  const schema = await configSchemaOf(plugin);
  if (schema !== undefined) {
    pluginSchemas.set(
      plugin,
      schema,
    );
  }
}

const schema = buildJsonSchema(pluginSchemas);

await writeFile(
  outPath,
  `${JSON.stringify(
    schema,
    null,
    2,
  )}\n`,
  'utf8',
);

console.log(`wrote ${outPath}`);
