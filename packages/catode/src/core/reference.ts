/** JSON Schema keyword, set through Zod's `.meta()`: the string is a key of the named slice. */
export const REFERENCE_KEYWORD = 'x-reference';

export type Reference = {
  slice: string;
  key: string;
  path: (string | number)[];
};

type SchemaNode = {
  [REFERENCE_KEYWORD]?: string;
  properties?: Record<string, SchemaNode>;
  additionalProperties?: SchemaNode | boolean;
  items?: SchemaNode;
  anyOf?: (SchemaNode & { type?: string })[];
};

/** Every reference `value` holds, going by a JSON Schema it conforms to. */
export function findReferences(
  schema: SchemaNode,
  value: unknown,
  path: (string | number)[] = [],
): Reference[] {
  const node = unwrapNullable(schema);
  const slice = node[REFERENCE_KEYWORD];
  if (typeof value === 'string') {
    return slice === undefined
      ? []
      : [
          {
            slice,
            key: value,
            path,
          },
        ];
  }
  if (typeof value !== 'object' || value === null) {
    return [];
  }
  const children: [string | number, unknown][] = Array.isArray(value)
    ? [...value.entries()]
    : Object.entries(value);
  return children.flatMap(([
    key,
    child,
  ]) => {
    const childSchema = typeof key === 'number'
      ? node.items
      : node.properties?.[key] ?? node.additionalProperties;
    return typeof childSchema === 'object'
      ? findReferences(
          childSchema,
          child,
          [
            ...path,
            key,
          ],
        )
      : [];
  });
}

function unwrapNullable(schema: SchemaNode): SchemaNode {
  const branches = schema.anyOf?.filter(({ type }) => type !== 'null');
  return branches?.length === 1 && branches[0] !== undefined ? branches[0] : schema;
}
