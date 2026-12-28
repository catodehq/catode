import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  expect,
  it,
} from 'vitest';
import { buildJsonSchema } from '@/core/config/buildJsonSchema';
import type { ZodType } from '@/core/zod';
import { defaultPlugins } from './defaultPlugins';

const committed = fileURLToPath(new URL(
  '../config.schema.json',
  import.meta.url,
));

it(
  'config.schema.json describes the config of every bundled plugin that has one, and of no other (regenerate it with `npm run generate:config-schema --workspace=@catode/catode`)',
  async () => {
    const schemas = new Map<string, ZodType<unknown>>();
    for (const plugin of defaultPlugins) {
      if (plugin.configSchema !== undefined) {
        schemas.set(
          plugin.name,
          plugin.configSchema,
        );
      }
    }
    const file = JSON.parse(await readFile(
      committed,
      'utf8',
    )) as unknown;
    expect(file).toEqual(buildJsonSchema(schemas));
  },
);
