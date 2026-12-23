import type { Command } from '@/core/command';
import { z } from '@/core/zod';
import { delayInputFields } from '@/schemas';

// Not a registered command — the interpreter handles this step keyword inline.
export const sleepArgsSchema = z
  .object(delayInputFields)
  .refine(
    (v) => (v.duration != null) !== (v.until != null),
    { message: 'scripts:sleep needs exactly one of `duration` or `until`' },
  );

export function buildScriptValidator(commandSchema: z.ZodType<Command>): {
  step: z.ZodType<Record<string, unknown>>;
  script: z.ZodType<unknown>;
} {
  // stepSchema and parallelArgsSchema are mutually recursive via z.lazy — order doesn't matter.
  const stepSchema: z.ZodType<Record<string, unknown>> = z.lazy(() =>
    z
      .record(
        z.string(),
        z.unknown(),
      )
      .refine(
        (o) => Object.keys(o).length === 1,
        { message: 'each step must be a single-key envelope' },
      )
      .superRefine((
        envelope,
        ctx,
      ) => {
        const entries = Object.entries(envelope);
        if (entries.length !== 1) {
          return;
        }
        const [
          key,
          args,
        ] = entries[0]!;
        const keywordSchema = key === 'scripts:sleep'
          ? sleepArgsSchema
          : key === 'scripts:parallel'
            ? parallelArgsSchema
            : undefined;
        const result = keywordSchema === undefined
          ? commandSchema.safeParse(envelope)
          : keywordSchema.safeParse(args);
        if (!result.success) {
          const prefix = keywordSchema === undefined ? [] : [key];
          for (const issue of result.error.issues) {
            ctx.addIssue({
              ...issue,
              path: [
                ...prefix,
                ...issue.path,
              ],
            });
          }
        }
      }));

  const parallelArgsSchema: z.ZodType<{ branches: Array<Array<Record<string, unknown>>> }> = z.lazy(() =>
    z.object({
      branches: z
        .array(z.array(stepSchema))
        .min(
          1,
          { message: 'scripts:parallel requires at least one branch' },
        ),
    }));

  const script = z.object({
    name: z.string(),
    description: z.string().max(1024).optional(),
    steps: z.array(stepSchema),
  });

  return {
    step: stepSchema,
    script,
  };
}
