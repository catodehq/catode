import { isDeepStrictEqual } from 'node:util';
import { Cron as CronExpression } from 'croner';
import { hasRole } from '@/core/auth';
import type { Role } from '@/core/auth';
import { defineCollection } from '@/core/collection';
import { cmd } from '@/core/command';
import type { Command } from '@/core/command';
import type {
  Plugin,
  PluginContext,
} from '@/core/plugin';
import { createReducer } from '@/core/storage';
import { describeIssues } from '@/core/utils';
import { z } from '@/core/zod';
import { plainMessage } from '@/lib/errors';
import { nameSchema } from '@/schemas';
import type {
  Cron,
  CronRunsState,
  CronsState,
} from './types';

const cronNameSchema = nameSchema('cron name');

const cronScheduleSchema = z
  .string()
  .min(1)
  .refine(
    (value) => {
      try {
        new CronExpression(value); // parse-only; no callback
        return true;
      } catch {
        return false;
      }
    },
    { message: 'invalid cron expression' },
  );

const cronCommandSchema = z.record(
  z.string(),
  z.unknown(),
);

export const cronSchema = z.object({
  name: cronNameSchema.meta({
    title: 'Name',
    examples: ['nightly-refresh'],
  }),
  schedule: cronScheduleSchema.meta({
    title: 'Schedule',
    description: 'Cron expression with the fields minute, hour, day of month, month and day of week',
    examples: ['0 3 * * *'],
  }),
  description: z.string().max(256)
    .meta({ title: 'Description' })
    .optional(),
  enabled: z.boolean().meta({ title: 'Enabled' })
    .default(true),
  command: cronCommandSchema.meta({
    title: 'Command',
    description: 'The command to run, with its arguments',
    examples: [{ 'outputs:refresh': { output: 'main' } }],
  }),
});

export const crons = defineCollection({
  name: 'cron',
  noun: 'cron',
  key: 'name',
  schema: cronSchema,
  description: 'Cron jobs',
  actions: { fire: 'cron:fire' },
  page: {
    label: 'Cron',
    icon: 'schedule',
    text: 'description',
    badges: [
      'schedule',
      'enabled',
    ],
  },
});

function nextDelayMs(schedule: string): number | null {
  const next = new CronExpression(schedule).nextRun();
  if (next === null) {
    return null;
  }
  return Math.max(
    0,
    next.getTime() - Date.now(),
  );
}

function armNextFire(
  context: PluginContext,
  cron: Cron,
): void {
  const delay = nextDelayMs(cron.schedule);
  if (delay === null) {
    context.logger.warn(
      {
        name: cron.name,
        schedule: cron.schedule,
      },
      'cron has no future run; not scheduling',
    );
    return;
  }
  context.scheduler.scheduleOnce({
    id: cron.name,
    delayMs: delay,
    command: cmd(
      'cron:fire',
      { name: cron.name },
    ),
    persistence: 'memory',
  });
}

export const cronPlugin: Plugin = {
  name: 'cron',
  resources: [crons.resource],

  onRegister(context) {
    context.store.register<CronRunsState>({
      name: 'cron-runs',
      initialState: {},
      persistent: false,
      reducer: createReducer<CronRunsState>({
        'cron:fire-completed': (
          state,
          {
            name,
            startedAt,
            finishedAt,
          },
        ) => {
          state[name] = {
            name,
            status: 'success',
            startedAt,
            finishedAt,
          };
        },
        'cron:fire-errored': (
          state,
          {
            name,
            startedAt,
            finishedAt,
            message,
          },
        ) => {
          state[name] = {
            name,
            status: 'error',
            startedAt,
            finishedAt,
            error: { message },
          };
        },
        'cron:deleted': (
          state,
          { name },
        ) => {
          delete state[name];
        },
      }),
    });

    const cronCeiling = (): Role => context.commands.getRequiredRole('cron:create');
    const assertCommandWithinCeiling = (
      command: Command,
      name: string,
    ): void => {
      const ceiling = cronCeiling();
      const key = Object.keys(command)[0];
      if (key === undefined) {
        return;
      }
      const required = context.commands.getRequiredRole(key);
      if (!hasRole(
        ceiling,
        required,
      )) {
        throw context.createError({
          kind: 'forbidden',
          name: 'CronCommandRoleExceededError',
          message: `Cron command '${key}' requires role '${required}', above the '${ceiling}' ceiling — admin-only commands can't run from a cron.`,
          metadata: {
            name,
            command: key,
          },
        });
      }
    };

    const assertCommandValid = (
      command: Command,
      name: string,
    ): void => {
      const result = z.object({ command: context.commands.envelopeSchema() }).safeParse({ command });
      if (!result.success) {
        throw context.createError({
          kind: 'invalid',
          name: 'CronCommandInvalidError',
          message: `Invalid command for cron '${name}': ${describeIssues(result.error)}`,
          cause: result.error,
          metadata: { name },
        });
      }
    };

    const {
      slice,
      get,
      require,
    } = crons.register(
      context,
      {
        beforeSave: (
          cron,
          previous,
        ) => {
          assertCommandWithinCeiling(
            cron.command,
            cron.name,
          );
          if (!isDeepStrictEqual(
            cron.command,
            previous?.command,
          )) {
            assertCommandValid(
              cron.command,
              cron.name,
            );
          }
        },
      },
    );

    const armOrCancel = (
      next: Cron | undefined,
      prev: Cron | undefined,
      name: string,
    ): void => {
      if (next === prev) {
        return;
      }
      context.scheduler.cancel(name);
      if (next?.enabled) {
        armNextFire(
          context,
          next,
        );
      }
    };
    const unsubscribe = slice.subscribe(
      (state) => state,
      (
        next,
        prev,
      ) => {
        const names = new Set([
          ...Object.keys(prev),
          ...Object.keys(next),
        ]);
        for (const name of names) {
          armOrCancel(
            next[name],
            prev[name],
            name,
          );
        }
      },
    );
    context.onCleanup(unsubscribe);

    context.commands.register({
      name: 'cron:enable',
      description: 'Enable a cron job',
      schema: z.object({ name: cronNameSchema }),
      handler: async ({ name }) => {
        const existing = require(name);
        if (existing.enabled) {
          return;
        }
        await context.commands.execute(cmd(
          'cron:update',
          {
            name,
            patch: { enabled: true },
          },
        ));
      },
    });

    context.commands.register({
      name: 'cron:disable',
      description: 'Disable a cron job',
      schema: z.object({ name: cronNameSchema }),
      handler: async ({ name }) => {
        const existing = require(name);
        if (!existing.enabled) {
          return;
        }
        await context.commands.execute(cmd(
          'cron:update',
          {
            name,
            patch: { enabled: false },
          },
        ));
      },
    });

    context.commands.register({
      name: 'cron:fire',
      description: 'Run the command of a cron job now. The schedule doesn\'t change.',
      schema: z.object({ name: cronNameSchema }),
      handler: async ({ name }) => {
        const cron = get(name);
        if (cron === undefined) {
          return; // deleted between schedule and fire — drop silently
        }
        // Re-arm before dispatch so a slow/failing command doesn't delay the next tick.
        if (cron.enabled) {
          armNextFire(
            context,
            cron,
          );
        }
        const startedAt = Date.now();
        try {
          await context.commands.execute(
            cron.command,
            { maxRole: cronCeiling() },
          );
          context.bus.emit(
            'cron:fire-completed',
            {
              name,
              startedAt,
              finishedAt: Date.now(),
            },
          );
        } catch (error) {
          const message = plainMessage(error);
          context.logger.error(
            {
              error,
              name,
              command: cron.command,
            },
            'cron command threw',
          );
          context.bus.emit(
            'cron:fire-errored',
            {
              name,
              startedAt,
              finishedAt: Date.now(),
              message,
            },
          );
        }
      },
    });
  },

  onStart(context) {
    const crons = context.store.slice<CronsState>('cron').get();
    for (const cron of Object.values(crons)) {
      if (cron.enabled) {
        armNextFire(
          context,
          cron,
        );
      }
    }
  },
};
