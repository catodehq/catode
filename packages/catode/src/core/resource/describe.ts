import type { CommandDefinition } from '@/core/command';
import type { QueryDefinition } from '@/core/query';
import { inputJsonSchema } from '@/core/utils';
import {
  createBody,
  updateBody,
} from './bodies';
import type {
  CollectionDescription,
  ResourceDescription,
  ResourceDescriptor,
} from './types';

/** What the caller may use: each function returns the definition of a command it may run or a query it may read, and `undefined` for any other. */
export type AllowedDefinitions = {
  command: (name: string) => CommandDefinition | undefined;
  query: (name: string) => QueryDefinition | undefined;
};

const describedBy = (definition: { description?: string | undefined }): { description?: string } =>
  (definition.description === undefined ? {} : { description: definition.description });

/** A resource as a client is told about it, with the operations and computed fields that `allowed` has a definition for. */
export function describeResource(
  descriptor: ResourceDescriptor,
  plugin: string,
  allowed: AllowedDefinitions,
): ResourceDescription {
  const base = {
    name: descriptor.name,
    plugin,
    slice: descriptor.slice,
    ...(descriptor.description === undefined ? {} : { description: descriptor.description }),
  };
  if (descriptor.kind === 'singleton') {
    return {
      ...base,
      kind: 'singleton',
    };
  }
  const lookup = (command: string | undefined): CommandDefinition | undefined => (command === undefined ? undefined : allowed.command(command));
  const create = lookup(descriptor.commands?.create);
  const update = lookup(descriptor.commands?.update);
  const patch = update === undefined
    ? undefined
    : updateBody(
        descriptor,
        update,
      );
  const actions = Object.entries(descriptor.actions ?? {}).flatMap(([
    name,
    command,
  ]): CollectionDescription['actions'] => {
    const definition = allowed.command(command);
    return definition === undefined
      ? []
      : [
          {
            name,
            ...describedBy(definition),
          },
        ];
  });
  const computed = Object.entries(descriptor.computed ?? {}).flatMap(([
    name,
    query,
  ]): CollectionDescription['computed'] => {
    const definition = allowed.query(query);
    return definition === undefined
      ? []
      : [
          {
            name,
            ...describedBy(definition),
            slices: definition.slices,
          },
        ];
  });
  return {
    ...base,
    kind: 'collection',
    key: descriptor.key,
    ...(create === undefined
      ? {}
      : {
          create: {
            schema: inputJsonSchema(createBody(
              descriptor,
              create,
            )),
          },
        }),
    ...(patch === undefined ? {} : { update: { schema: inputJsonSchema(patch) } }),
    ...(lookup(descriptor.commands?.delete) === undefined ? {} : { delete: { force: descriptor.forceDelete === true } }),
    actions,
    computed,
    ...(descriptor.page === undefined ? {} : { page: descriptor.page }),
  };
}
