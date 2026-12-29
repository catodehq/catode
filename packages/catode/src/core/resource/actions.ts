import { z } from '@/core/zod';
import type { ZodType } from '@/core/zod';
import type {
  CollectionResource,
  ResourceDescriptor,
} from './types';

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

export type ActionCommand = {
  action: string;
  command: string;
  /** The argument of the command that gets the entry's key. */
  argument: string;
};

/** A collection's actions with the command each runs and the argument that gets the entry's key: the resource's `key` unless the action names another. */
export function actionsOf(descriptor: CollectionResource): ActionCommand[] {
  return Object.entries(descriptor.actions ?? {}).map(([
    action,
    target,
  ]) => (typeof target === 'string'
    ? {
        action,
        command: target,
        argument: descriptor.key,
      }
    : {
        action,
        ...target,
      }));
}

/** Whether a command can be called with an entry's key and nothing else: its arguments are an object with that argument, and every other field may be left out. */
export function takesKeyAlone(
  schema: ZodType,
  argument: string,
): boolean {
  if (!(schema instanceof z.ZodObject)) {
    return false;
  }
  const shape = schema.shape as Record<string, ZodType>;
  return argument in shape && Object.entries(shape).every(([
    name,
    field,
  ]) => name === argument || field.safeParse(undefined).success);
}
