import { writeFile } from 'node:fs/promises';
import {
  dirname,
  resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ZodType } from 'zod';
import { buildJsonSchema } from '../src/core/config/buildJsonSchema.ts';
import { authConfigSchema } from '../src/plugins/auth/configSchema.ts';
import { connectivityCheckConfigSchema } from '../src/plugins/connectivity-check/configSchema.ts';
import { devHttpConfigSchema } from '../src/plugins/dev-http/configSchema.ts';
import { hostControlConfigSchema } from '../src/plugins/host-control/configSchema.ts';
import { hostInfoConfigSchema } from '../src/plugins/host-info/configSchema.ts';
import { mockRendererConfigSchema } from '../src/plugins/mock-renderer/configSchema.ts';
import { mqttConfigSchema } from '../src/plugins/mqtt/configSchema.ts';
import { rendererBridgeConfigSchema } from '../src/plugins/renderer-bridge/configSchema.ts';
import { restApiConfigSchema } from '../src/plugins/rest-api/configSchema.ts';
import { screenshotsConfigSchema } from '../src/plugins/screenshots/configSchema.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(
  here,
  '..',
  'config.schema.json',
);

const pluginSchemas = new Map<string, ZodType<unknown>>([
  [
    'auth',
    authConfigSchema as ZodType<unknown>,
  ],
  [
    'connectivity-check',
    connectivityCheckConfigSchema as ZodType<unknown>,
  ],
  [
    'dev-http',
    devHttpConfigSchema as ZodType<unknown>,
  ],
  [
    'host-control',
    hostControlConfigSchema as ZodType<unknown>,
  ],
  [
    'host-info',
    hostInfoConfigSchema as ZodType<unknown>,
  ],
  [
    'renderer-bridge',
    rendererBridgeConfigSchema as ZodType<unknown>,
  ],
  [
    'rest-api',
    restApiConfigSchema as ZodType<unknown>,
  ],
  [
    'screenshots',
    screenshotsConfigSchema as ZodType<unknown>,
  ],
  [
    'mock-renderer',
    mockRendererConfigSchema as ZodType<unknown>,
  ],
  [
    'mqtt',
    mqttConfigSchema as ZodType<unknown>,
  ],
]);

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
