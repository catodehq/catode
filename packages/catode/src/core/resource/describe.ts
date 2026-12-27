import type { CommandDefinition } from '@/core/command';
import { inputJsonSchema } from '@/core/utils';
import type {
  CollectionDescription,
  JsonSchema,
  ResourceDescription,
  ResourceDescriptor,
} from './types';

function patchOf(update: CommandDefinition): JsonSchema {
  const { properties } = inputJsonSchema(update.schema) as { properties?: Record<string, JsonSchema> };
  return properties?.['patch'] ?? {};
}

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
  const actions: CollectionDescription['actions'] = [];
  for (const [
    name,
    command,
  ] of Object.entries(descriptor.actions ?? {})) {
    const definition = find(command);
    if (definition !== undefined) {
      actions.push({
        name,
        ...(definition.description === undefined ? {} : { description: definition.description }),
      });
    }
  }
  return {
    ...base,
    kind: 'collection',
    key: descriptor.key,
    ...(create === undefined ? {} : { create: { schema: inputJsonSchema(descriptor.bodySchema?.create ?? create.schema) } }),
    ...(update === undefined
      ? {}
      : { update: { schema: descriptor.bodySchema?.update === undefined ? patchOf(update) : inputJsonSchema(descriptor.bodySchema.update) } }),
    ...(lookup(descriptor.commands?.delete) === undefined ? {} : { delete: { force: descriptor.forceDelete === true } }),
    actions,
    ...(descriptor.page === undefined ? {} : { page: descriptor.page }),
  };
}
