import { z } from '@/core/zod';
import type { ZodType } from '@/core/zod';

type JsonSchema = Record<string, unknown>;

const described = new WeakMap<ZodType, JsonSchema>();

/** A schema as a caller passes the value: a field with a default is not required. Made once per schema. */
export function inputJsonSchema(schema: ZodType): JsonSchema {
  const known = described.get(schema);
  if (known !== undefined) {
    return known;
  }
  const json = z.toJSONSchema(
    schema,
    {
      io: 'input',
      unrepresentable: 'any',
    },
  );
  described.set(
    schema,
    json,
  );
  return json;
}
