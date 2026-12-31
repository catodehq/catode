import { isPlainObject } from '@/core/utils';
import { z } from '@/core/zod';

type DroppedKeys = {
  path: (string | number)[];
  keys: string[];
  from: Record<string, unknown>;
};

/**
 * `schema.safeParse(input)` that also fails for a key the schema dropped. A Zod object drops a key it does not
 * declare, so a misspelled optional argument reads as one that was not given.
 */
export function parseStrictly<S extends z.ZodType>(
  schema: S,
  input: unknown,
): z.ZodSafeParseResult<z.output<S>> {
  const result = schema.safeParse(input);
  if (!result.success) {
    return result;
  }
  const dropped = droppedKeys(
    input,
    result.data,
    [],
  );
  if (dropped.length === 0) {
    return result;
  }
  return {
    success: false,
    error: new z.ZodError(dropped.map(({
      path,
      keys,
      from,
    }) => unknownKeysIssue(
      keys,
      path,
      from,
    ))) as z.ZodError<z.output<S>>,
  };
}

/** The issue `parseStrictly` reports for keys a schema does not declare, for a caller that finds such keys itself. */
export function unknownKeysIssue(
  keys: string[],
  path: (string | number)[],
  input: Record<string, unknown>,
): z.core.$ZodIssue {
  return {
    code: 'unrecognized_keys',
    keys,
    path,
    message: `Unknown ${keys.length === 1 ? 'key' : 'keys'}: ${keys.map((key) => `'${key}'`).join(', ')}`,
    input,
  };
}

function droppedKeys(
  input: unknown,
  output: unknown,
  path: (string | number)[],
): DroppedKeys[] {
  if (input === output) {
    return [];
  }
  if (Array.isArray(input) && Array.isArray(output)) {
    return input.flatMap((
      item: unknown,
      index,
    ) => droppedKeys(
      item,
      output[index],
      [
        ...path,
        index,
      ],
    ));
  }
  if (!isPlainObject(input) || !isPlainObject(output)) {
    return [];
  }
  const given = Object.keys(input).filter((key) => input[key] !== undefined);
  const keys = given.filter((key) => !(key in output));
  return [
    ...(keys.length > 0
      ? [
          {
            path,
            keys,
            from: input,
          },
        ]
      : []),
    ...given.filter((key) => key in output).flatMap((key) => droppedKeys(
      input[key],
      output[key],
      [
        ...path,
        key,
      ],
    )),
  ];
}

/** The path of every key of `input` that parsing dropped, given what the schema made of it. */
export function droppedKeyPaths(
  input: unknown,
  output: unknown,
): (string | number)[][] {
  return droppedKeys(
    input,
    output,
    [],
  ).flatMap(({
    path,
    keys,
  }) => keys.map((key) => [
    ...path,
    key,
  ]));
}
