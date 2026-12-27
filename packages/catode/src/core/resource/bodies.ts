import type { CommandDefinition } from '@/core/command';
import { z } from '@/core/zod';
import type { ZodType } from '@/core/zod';
import type { CollectionResource } from './types';

/** What a caller sends to create an entry: the descriptor's own schema, else what the create command takes. */
export const createBody = (
  descriptor: CollectionResource,
  command: CommandDefinition,
): ZodType => descriptor.bodySchema?.create ?? command.schema;

/** What a caller sends to change an entry: the descriptor's own schema, else the `patch` the update command takes. */
export function updateBody(
  descriptor: CollectionResource,
  command: CommandDefinition,
): ZodType | undefined {
  if (descriptor.bodySchema?.update !== undefined) {
    return descriptor.bodySchema.update;
  }
  return command.schema instanceof z.ZodObject ? (command.schema.shape as Record<string, ZodType | undefined>)['patch'] : undefined;
}
