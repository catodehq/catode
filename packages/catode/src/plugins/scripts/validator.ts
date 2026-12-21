import type { CommandDefinition } from '@/core/command';
import { z } from '@/core/zod';
import { delayInputFields } from '@/schemas';

// Not a registered command — the interpreter handles this step keyword inline.
export const sleepArgsSchema = z
  .object(delayInputFields)
  .refine(
    (v) => (v.duration != null) !== (v.until != null),
    { message: 'scripts:sleep needs exactly one of `duration` or `until`' },
  );

export function buildScriptValidator(commands: CommandDefinition[]): {
  step: z.ZodType<Record<string, unknown>>;
  script: z.ZodType<unknown>;
} {
  const commandSchemas = new Map<string, z.ZodType>();
  for (const definition of commands) {
    commandSchemas.set(
      definition.name,
      definition.schema,
    );
  }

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
        const argSchema = key === 'scripts:sleep'
          ? sleepArgsSchema
          : key === 'scripts:parallel'
            ? parallelArgsSchema
            : commandSchemas.get(key);
        if (argSchema === undefined) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `Unknown command or step keyword: '${key}'`,
          });
          return;
        }
        const result = argSchema.safeParse(args);
        if (!result.success) {
          for (const issue of result.error.issues) {
            ctx.addIssue({
              ...issue,
              path: [
                key,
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
