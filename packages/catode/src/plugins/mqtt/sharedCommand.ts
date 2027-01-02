import sift from 'sift';
import type * as Sift from 'sift';
import { parseStrictly } from '@/core/parseStrictly';
import {
  describeIssues,
  isPlainObject,
  issueMessage,
} from '@/core/utils';
import { z } from '@/core/zod';
import type { ZodType } from '@/core/zod';

// sift's CommonJS entry puts every export on its default export, and Node gives an ES module nothing else.
const {
  $all,
  $and,
  $eq,
  $in,
  $ne,
  $nin,
  $nor,
  $not,
  $options,
  $or,
  $regex,
  $size,
  createQueryTester,
} = sift as unknown as typeof Sift;

// Named one by one and never sift's own set: its `$where` runs its argument as code, and a query comes from
// whoever can publish to the topic.
const OPERATIONS = {
  $all,
  $and,
  $eq,
  $in,
  $ne,
  $nin,
  $nor,
  $not,
  $options,
  $or,
  $regex,
  $size,
};

/** What a query can ask about a gateway. */
export type GatewayIdentity = {
  name: string;
  labels: readonly string[];
};

type Query = Record<string, unknown>;

// A union answers "Invalid input" for a mistake inside any of its members, so the schema is chosen from the value.
function schemaFor(choose: (value: unknown) => ZodType): ZodType {
  return z.unknown().superRefine((
    value,
    context,
  ) => {
    const result = parseStrictly(
      choose(value),
      value,
    );
    for (const issue of result.error?.issues ?? []) {
      context.addIssue({
        code: 'custom',
        message: issueMessage(issue),
        path: [...issue.path],
      });
    }
  });
}

const textSchema = z.string();
const textsSchema = z.array(z.string());
const equalSchema = z.union(
  [
    textSchema,
    textsSchema,
  ],
  { error: 'Must be text or a list of texts' },
);

const conditionSchema: ZodType = z.lazy(() => z.object({
  $eq: equalSchema,
  $ne: equalSchema,
  $in: textsSchema,
  $nin: textsSchema,
  $all: textsSchema,
  $size: z.number().int().min(0),
  $regex: textSchema,
  $options: textSchema,
  $not: conditionSchema,
}).partial());

const matchSchema = schemaFor((value) => (isPlainObject(value) ? conditionSchema : equalSchema));

const querySchema: ZodType = z.lazy(() => z.object(
  {
    name: matchSchema,
    labels: matchSchema,
    $and: z.array(querySchema).min(1),
    $or: z.array(querySchema).min(1),
    $nor: z.array(querySchema).min(1),
  },
  { error: 'Must be "all" or a query over `name` and `labels`' },
).partial());

const sharedCommandSchema = z.object({
  select: schemaFor((value) => (value === 'all' ? z.literal('all') : querySchema)),
  command: z.record(
    z.string(),
    z.unknown(),
  ),
});

/** A message on the topic every gateway reads, as one gateway reads it: whether it is selected, and the command as `{ name: args }`. */
export type SharedCommand
  = | {
    ok: true;
    selected: boolean;
    command: Record<string, unknown>;
  }
  | {
    ok: false;
    error: string;
  };

export function readSharedCommand(
  value: unknown,
  gateway: GatewayIdentity,
): SharedCommand {
  const result = parseStrictly(
    sharedCommandSchema,
    value,
  );
  if (!result.success) {
    return {
      ok: false,
      error: describeIssues(result.error),
    };
  }
  const { command } = result.data;
  const select = result.data.select as 'all' | Query;
  if (select === 'all') {
    return {
      ok: true,
      selected: true,
      command,
    };
  }
  if (Object.keys(select).length === 0) {
    return {
      ok: false,
      error: 'select: An empty query would select every gateway. To select all of them, write "all"',
    };
  }
  try {
    return {
      ok: true,
      selected: createQueryTester<GatewayIdentity>(
        select,
        { operations: OPERATIONS },
      )(gateway),
      command,
    };
  } catch (error) {
    return {
      ok: false,
      error: `select: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
