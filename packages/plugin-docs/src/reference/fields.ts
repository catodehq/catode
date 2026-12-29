import type { JsonSchema } from './types';

export type Field = {
  /** Where the value goes, from the schema the table is of: `trustedNetworks.admin`. */
  path: string;
  type: string;
  required: boolean;
  description?: string;
  default?: string;
};

/** Every value of an object schema that a person can set, nested ones by their full path. */
export function fieldsOf(
  schema: JsonSchema,
  parent = '',
): Field[] {
  return Object.entries(schema.properties ?? {}).flatMap(([
    name,
    property,
  ]) => {
    const path = parent === '' ? name : `${parent}.${name}`;
    const nested = fieldsOf(
      property,
      path,
    );
    const own: Field = {
      path,
      type: describeType(property),
      required: schema.required?.includes(name) ?? false,
      ...(property.description === undefined ? {} : { description: property.description }),
      ...(property.default === undefined || nested.length > 0 ? {} : { default: JSON.stringify(property.default) }),
    };
    return nested.length > 0 && own.description === undefined && !own.required
      ? nested
      : [
          own,
          ...nested,
        ];
  });
}

function describeType(schema: JsonSchema): string {
  const options = schema.anyOf ?? schema.oneOf;
  if (options !== undefined) {
    return [...new Set(options.map(describeType))].join(' or ');
  }
  if (schema.const !== undefined) {
    return JSON.stringify(schema.const);
  }
  if (schema.enum !== undefined) {
    return schema.enum.map((value) => JSON.stringify(value)).join(' or ');
  }
  if (schema.type === 'array') {
    return schema.items === undefined ? 'list' : `list of ${describeType(schema.items)}`;
  }
  if (schema.type === undefined) {
    return 'any value';
  }
  const type = Array.isArray(schema.type) ? schema.type.join(' or ') : schema.type;
  return `${type}${range(schema)}`;
}

function range({
  minimum,
  maximum,
}: JsonSchema): string {
  const isLimit = (value: number | undefined): value is number => value !== undefined && Math.abs(value) < Number.MAX_SAFE_INTEGER;
  if (isLimit(minimum) && isLimit(maximum)) {
    return `, ${minimum} to ${maximum}`;
  }
  if (isLimit(minimum)) {
    return `, ${minimum} or more`;
  }
  return isLimit(maximum) ? `, at most ${maximum}` : '';
}
