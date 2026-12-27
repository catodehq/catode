export type JsonSchema = {
  type?: string | string[];
  title?: string;
  description?: string;
  default?: unknown;
  enum?: unknown[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema;
  anyOf?: JsonSchema[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  format?: string;
  examples?: unknown[];
  // The string holds text of this kind (`text/css`).
  contentMediaType?: string;
  // The value is a key of this slice.
  'x-reference'?: string;
};

export type FieldKind
  = | 'boolean'
    | 'integer'
    | 'number'
    | 'string'
    | 'code'
    | 'enum'
    | 'channel'
    | 'object'
    | 'freeform';

const CODE_LANGUAGES = {
  'text/css': 'css',
  'text/javascript': 'js',
  'application/json': 'json',
  'application/yaml': 'yaml',
} as const;

export type CodeLanguage = (typeof CODE_LANGUAGES)[keyof typeof CODE_LANGUAGES];

/** The editor language for a string field that says what kind of text it holds. */
export const codeLanguage = (schema: JsonSchema): CodeLanguage | undefined =>
  (CODE_LANGUAGES as Record<string, CodeLanguage>)[schema.contentMediaType ?? ''];

export const asSchema = (value: unknown): JsonSchema => (typeof value === 'object' && value !== null ? value as JsonSchema : {});

/** The object schema with only these properties. */
export function pickProperties(
  schema: JsonSchema,
  names: readonly string[],
): JsonSchema {
  return {
    ...schema,
    properties: Object.fromEntries(Object.entries(schema.properties ?? {}).filter(([name]) => names.includes(name))),
    ...(schema.required === undefined ? {} : { required: schema.required.filter((name) => names.includes(name)) }),
  };
}

// Zod emits `.nullable()` as `anyOf: [{…}, { type: 'null' }]`; the form treats
// null like unset, so the non-null branch is what gets rendered.
export function unwrapNullable(schema: JsonSchema): JsonSchema {
  const branches = schema.anyOf?.filter((branch) => branch.type !== 'null');
  if (schema.anyOf !== undefined && branches?.length === 1) {
    const {
      anyOf: _anyOf,
      ...rest
    } = schema;
    return {
      ...rest,
      ...branches[0],
    };
  }
  return schema;
}

export const typeOf = (schema: JsonSchema): string | undefined => (Array.isArray(schema.type) ? schema.type[0] : schema.type);

export function fieldKind(schema: JsonSchema): FieldKind {
  if (schema.enum !== undefined) {
    return 'enum';
  }
  const type = typeOf(schema);
  switch (type) {
    case 'boolean':
    case 'integer':
    case 'number':
      return type;
    case 'string':
      if (schema['x-reference'] === 'channels') {
        return 'channel';
      }
      return codeLanguage(schema) === undefined ? 'string' : 'code';
    case 'object':
      return schema.properties !== undefined ? 'object' : 'freeform';
    default:
      return 'freeform';
  }
}

export const isRequired = (
  schema: JsonSchema,
  key: string,
): boolean => schema.required?.includes(key) ?? false;
