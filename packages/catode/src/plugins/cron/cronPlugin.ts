import { Cron as CronExpression } from 'croner';
import { hasRole } from '@/core/auth';
import type { Role } from '@/core/auth';
import { cmd } from '@/core/command';
import type { Command } from '@/core/command';
import {
  applyPatch,
  patchSchema,
} from '@/core/patch';
import type { Plugin } from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import type { SchedulerApi } from '@/core/scheduler';
import { createReducer } from '@/core/storage';
import { describeIssues } from '@/core/utils';
import { z } from '@/core/zod';
import { plainMessage } from '@/lib/errors';
import type {
  Cron,
  CronRunsState,
  CronsState,
} from './types';

const cronNameSchema = z
  .string()
  .min(1)
  .max(256)
  .regex(
    /^[a-zA-Z0-9](?:[a-zA-Z0-9_-]*[a-zA-Z0-9])?$/,
    'cron name must be alphanumeric, with `-` or `_` allowed in the middle',
  );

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
    description: 'A cron expression: minute, hour, day of month, month, day of week',
    examples: ['0 3 * * *'],
  }),
  description: z.string().max(256)
    .meta({ title: 'Description' })
    .optional(),
  enabled: z.boolean().meta({ title: 'Enabled' })
    .default(true),
  command: cronCommandSchema.meta({
    title: 'Command',
    description: 'One command with its arguments, run at every time the schedule names',
    examples: [{ 'outputs:refresh': { output: 'main' } }],
  }),
});

export const cronPatchSchema = patchSchema(
  cronSchema,
  'name',
);

export const cronResource: ResourceDescriptor = {
  name: 'cron',
  slice: 'cron',
  key: 'name',
  description: 'Recurring command schedules',
  keySchema: cronNameSchema,
  commands: {
    create: 'cron:create',
    update: 'cron:update',
    delete: 'cron:delete',
  },
  bodySchema: {
    create: cronSchema,
    update: cronPatchSchema,
  },
  actions: { fire: 'cron:fire' },
  page: {
    label: 'Cron',
    noun: 'cron',
    icon: 'schedule',
    text: 'description',
    badges: [
      'schedule',
      'enabled',
    ],
  },
};

const timerId = (name: string): string => `cron:${name}`;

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

export const cronPlugin: Plugin = {
  name: 'cron',
  resources: [cronResource],

  onRegister(context) {
    const slice = context.store.register<CronsState>({
      name: 'cron',
      initialState: {},
      persistent: true,
      stateSchema: z.record(
        z.string(),
        cronSchema,
      ),
      reducer: createReducer<CronsState>({
        'cron:created': (
          state,
          cron,
        ) => {
          state[cron.name] = cron;
        },
        'cron:updated': (
          state,
          cron,
        ) => {
          state[cron.name] = cron;
        },
        'cron:deleted': (
          state,
          { name },
        ) => {
          delete state[name];
        },
      }),
    });

    // Memory-only — cleared on restart; a stale "running" status across a restart would be a lie.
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

    const armNextFire = (
      scheduler: SchedulerApi,
      cron: Cron,
    ): void => {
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
      scheduler.scheduleOnce({
        id: timerId(cron.name),
        delayMs: delay,
        command: cmd(
          'cron:fire',
          { name: cron.name },
        ),
        persistence: 'memory',
      });
    };

    const armOrCancel = (
      next: Cron | undefined,
      prev: Cron | undefined,
      name: string,
    ): void => {
      if (next === prev) {
        return;
      }
      context.scheduler.cancel(timerId(name));
      if (next?.enabled) {
        armNextFire(
          context.scheduler,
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
          name: 'CronCommandInvalidError',
          message: `Invalid command for cron '${name}': ${describeIssues(result.error)}`,
          cause: result.error,
          metadata: { name },
        });
      }
    };

    context.commands.register({
      name: 'cron:create',
      description: 'Create a recurring command schedule',
      schema: cronSchema,
      handler: (cron) => {
        if (slice.get()[cron.name] !== undefined) {
          throw context.createError({
            name: 'CronAlreadyExistsError',
            message: `Cron '${cron.name}' already exists`,
            metadata: { name: cron.name },
          });
        }
        assertCommandWithinCeiling(
          cron.command,
          cron.name,
        );
        assertCommandValid(
          cron.command,
          cron.name,
        );
        context.bus.emit(
          'cron:created',
          cron,
        );
      },
    });

    context.commands.register({
      name: 'cron:update',
      description: 'Update a cron by name (patch; name itself is immutable)',
      schema: z.object({
        name: cronNameSchema,
        patch: cronPatchSchema,
      }),
      handler: ({
        name,
        patch,
      }) => {
        const existing = slice.get()[name];
        if (!existing) {
          throw context.createError({
            name: 'CronNotFoundError',
            message: `Cron '${name}' not found`,
            metadata: { name },
          });
        }
        const merged = cronSchema.parse(applyPatch(
          existing,
          patch,
        ));
        assertCommandWithinCeiling(
          merged.command,
          name,
        );
        if (patch.command !== undefined) {
          assertCommandValid(
            merged.command,
            name,
          );
        }
        context.bus.emit(
          'cron:updated',
          merged,
        );
      },
    });

    context.commands.register({
      name: 'cron:delete',
      description: 'Delete a cron',
      schema: z.object({ name: cronNameSchema }),
      handler: ({ name }) => {
        if (slice.get()[name] === undefined) {
          throw context.createError({
            name: 'CronNotFoundError',
            message: `Cron '${name}' not found`,
            metadata: { name },
          });
        }
        context.bus.emit(
          'cron:deleted',
          { name },
        );
      },
    });

    context.commands.register({
      name: 'cron:enable',
      description: 'Enable a cron (no-op if already enabled)',
      schema: z.object({ name: cronNameSchema }),
      handler: async ({ name }) => {
        const existing = slice.get()[name];
        if (!existing) {
          throw context.createError({
            name: 'CronNotFoundError',
            message: `Cron '${name}' not found`,
            metadata: { name },
          });
        }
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
      description: 'Disable a cron (no-op if already disabled)',
      schema: z.object({ name: cronNameSchema }),
      handler: async ({ name }) => {
        const existing = slice.get()[name];
        if (!existing) {
          throw context.createError({
            name: 'CronNotFoundError',
            message: `Cron '${name}' not found`,
            metadata: { name },
          });
        }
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
      description: 'Fire a cron now: dispatch its command and re-arm the next occurrence',
      schema: z.object({ name: cronNameSchema }),
      handler: async ({ name }) => {
        const cron = slice.get()[name];
        if (cron === undefined) {
          return; // deleted between schedule and fire — drop silently
        }
        // Re-arm before dispatch so a slow/failing command doesn't delay the next tick.
        if (cron.enabled) {
          armNextFire(
            context.scheduler,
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
      if (!cron.enabled) {
        continue;
      }
      const delay = nextDelayMs(cron.schedule);
      if (delay === null) {
        context.logger.warn(
          {
            name: cron.name,
            schedule: cron.schedule,
          },
          'cron has no future run; not scheduling on startup',
        );
        continue;
      }
      context.scheduler.scheduleOnce({
        id: timerId(cron.name),
        delayMs: delay,
        command: cmd(
          'cron:fire',
          { name: cron.name },
        ),
        persistence: 'memory',
      });
    }
  },
};
