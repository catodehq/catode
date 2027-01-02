import { z } from '@/core/zod';
import type { ZodType } from '@/core/zod';
import type { ResourceDescriptor } from './types';

/** The CLI verbs every collection gets; an action cannot take one of these names. */
export const GENERATED_VERBS = [
  'list',
  'get',
  'create',
  'update',
  'delete',
] as const;

export type GeneratedVerb = (typeof GENERATED_VERBS)[number];

const ACTION_NAME = /^[a-z][a-z0-9-]*$/;

export const ACTION_NAME_RULE = `an action name is lower-case letters, digits and '-', and none of ${GENERATED_VERBS.join(', ')}`;

/** The first action of a resource whose name cannot be both a path segment and a CLI verb. */
export function invalidActionName(descriptor: ResourceDescriptor): string | undefined {
  if (descriptor.kind === 'singleton') {
    return undefined;
  }
  return Object.keys(descriptor.actions ?? {})
    .find((action) => !ACTION_NAME.test(action) || GENERATED_VERBS.some((verb) => verb === action));
}

/**
 * The argument that an entry's key is passed as, to the command of an action or the query of a computed
 * field: the one named like the resource's key when the schema has it, else the only one it requires.
 * `undefined` when the command or query cannot be called with the key alone.
 */
export function keyArgument(
  schema: ZodType,
  key: string,
): string | undefined {
  if (!(schema instanceof z.ZodObject)) {
    return undefined;
  }
  const shape = schema.shape as Record<string, ZodType>;
  const required = Object.entries(shape)
    .filter(([
      ,
      field,
    ]) => !field.safeParse(undefined).success)
    .map(([name]) => name);
  if (key in shape) {
    return required.every((name) => name === key) ? key : undefined;
  }
  return required.length === 1 ? required[0] : undefined;
}

/** The rule of `keyArgument` in words, for the error of a command or query that does not fit it. */
export const keyArgumentRule = (
  key: string,
  caller: string,
  callee: string,
): string => `${caller} passes it as '${key}' when the ${callee} has that argument, else as the only argument the ${callee} requires, and the ${callee} may require no other`;
