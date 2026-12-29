import type { CommandDefinition } from '@/core/command';
import { inputJsonSchema } from '@/core/utils';
import { actionsOf } from './actions';
import {
  createBody,
  updateBody,
} from './bodies';
import type {
  CollectionDescription,
  ResourceDescription,
  ResourceDescriptor,
} from './types';

/** A resource as a client is told about it. `find` returns a command the caller may run, and `undefined` for any other. */
export function describeResource(
  descriptor: ResourceDescriptor,
  plugin: string,
  find: (command: string) => CommandDefinition | undefined,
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
  const lookup = (command: string | undefined): CommandDefinition | undefined => (command === undefined ? undefined : find(command));
  const create = lookup(descriptor.commands?.create);
  const update = lookup(descriptor.commands?.update);
  const patch = update === undefined
    ? undefined
    : updateBody(
        descriptor,
        update,
      );
  const actions: CollectionDescription['actions'] = [];
  for (const {
    action,
    command,
  } of actionsOf(descriptor)) {
    const definition = find(command);
    if (definition !== undefined) {
      actions.push({
        name: action,
        ...(definition.description === undefined ? {} : { description: definition.description }),
      });
    }
  }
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
    ...(descriptor.page === undefined ? {} : { page: descriptor.page }),
  };
}
