import { z } from 'zod';
import type { ZodType } from 'zod';
import { coreConfigSchema } from './types.ts';

// No `@/...` imports — this file is imported by the build script, which runs
// under Node's TS-stripping and cannot resolve tsconfig path aliases.

// What a config file may contain: a key with a default is not required.
const asWritten = (schema: ZodType<unknown>): unknown => z.toJSONSchema(
  schema,
  { io: 'input' },
);

export function buildJsonSchema(pluginSchemas: Map<string, ZodType<unknown>>): Record<string, unknown> {
  const properties: Record<string, unknown> = {
    $schema: {
      description: 'Path or URL of the JSON Schema of this file. Editors use it for completion and validation; catode ignores it.',
      type: 'string',
    },
  };
  const coreJson = asWritten(coreConfigSchema) as Record<string, unknown> & {
    properties?: Record<string, unknown>;
  };
  if (coreJson.properties) {
    for (const [
      key,
      value,
    ] of Object.entries(coreJson.properties)) {
      properties[key] = makeStrict(value);
    }
  }
  for (const [
    name,
    schema,
  ] of pluginSchemas) {
    properties[name] = makeStrict(asWritten(schema));
  }
  return {
    $schema: 'http://json-schema.org/draft-07/schema#',
    type: 'object',
    properties,
    additionalProperties: false,
  };
}

function makeStrict(node: unknown): unknown {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) {
    return node;
  }
  const obj = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [
    key,
    value,
  ] of Object.entries(obj)) {
    if (key === '$schema') {
      continue;
    }
    out[key] = makeStrict(value);
  }
  if (out.type === 'object' && out.additionalProperties === undefined) {
    out.additionalProperties = false;
  }
  return out;
}
