import { parseStrictly } from '@/core/parseStrictly';
import { describeIssues } from '@/core/utils';
import { z } from '@/core/zod';

const selectionSchema = z.union(
  [
    z.literal('all'),
    z.object({ labels: z.array(z.string()).min(1) }),
  ],
  { error: 'Must be "all" or { "labels": [ … ] }' },
);

const sharedCommandSchema = z.object({
  select: selectionSchema,
  command: z.record(
    z.string(),
    z.unknown(),
  ),
});

/** Which gateways a command is for: all of them, or those that have every one of the labels. */
export type Selection = z.infer<typeof selectionSchema>;

/** A message on the topic every gateway reads: which gateways it is for, and the command as `{ name: args }`. */
export type SharedCommand = z.infer<typeof sharedCommandSchema>;

export type ParsedSharedCommand
  = | {
    ok: true;
    message: SharedCommand;
  }
  | {
    ok: false;
    error: string;
  };

export function parseSharedCommand(value: unknown): ParsedSharedCommand {
  const result = parseStrictly(
    sharedCommandSchema,
    value,
  );
  return result.success
    ? {
        ok: true,
        message: result.data,
      }
    : {
        ok: false,
        error: describeIssues(result.error),
      };
}

export function isSelected(
  select: Selection,
  labels: readonly string[],
): boolean {
  return select === 'all' || select.labels.every((label) => labels.includes(label));
}
