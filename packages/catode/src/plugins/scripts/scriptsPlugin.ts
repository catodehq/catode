import { hasRole } from '@/core/auth';
import type { Role } from '@/core/auth';
import type { Command } from '@/core/command';
import {
  applyPatch,
  patchSchema,
} from '@/core/patch';
import type { Plugin } from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { describeIssues } from '@/core/utils';
import { z } from '@/core/zod';
import { plainMessage } from '@/lib/errors';
import {
  nameSchema,
  resolveDelayMs,
} from '@/schemas';
import type {
  ScriptRunsState,
  ScriptsState,
  Step,
} from './types';
import {
  buildScriptValidator,
  sleepArgsSchema,
} from './validator';

const scriptNameSchema = nameSchema('script name');

const stepEnvelopeSchema = z
  .record(
    z.string(),
    z.unknown(),
  )
  .refine(
    (o) => Object.keys(o).length === 1,
    { message: 'each step must be a single-key envelope' },
  );

export const scriptSchema = z.object({
  name: scriptNameSchema.meta({
    title: 'Name',
    examples: ['morning-routine'],
  }),
  description: z.string().max(1024)
    .meta({ title: 'Description' })
    .optional(),
  steps: z.array(stepEnvelopeSchema).meta({
    title: 'Steps',
    description: 'List of commands that run in order. Use `scripts:sleep` to wait and `scripts:parallel` to run several `branches` at the same time.',
    examples: [
      [
        {
          'outputs:flash': {
            output: 'main',
            channel: 'clock',
            duration: '30s',
          },
        },
        { 'scripts:sleep': { duration: '30s' } },
        { 'outputs:refresh': { output: 'main' } },
      ],
    ],
  }),
});

export const scriptCreateSchema = scriptSchema;
export const scriptPatchSchema = patchSchema(
  scriptSchema,
  'name',
);

const SCRIPT_RUNS_SLICE = 'script-runs';

export const scriptsResource: ResourceDescriptor = {
  name: 'scripts',
  slice: 'scripts',
  key: 'name',
  description: 'Scripts',
  keySchema: scriptNameSchema,
  commands: {
    create: 'scripts:create',
    update: 'scripts:update',
    delete: 'scripts:delete',
  },
  actions: {
    run: 'scripts:run',
    stop: 'scripts:stop',
  },
  page: {
    label: 'Scripts',
    noun: 'script',
    icon: 'playlist_play',
    text: 'description',
  },
};

export const scriptRunsResource: ResourceDescriptor = {
  name: 'script-runs',
  slice: SCRIPT_RUNS_SLICE,
  key: 'name',
  description: 'The last run of each script since the gateway started',
  keySchema: scriptNameSchema,
};

class AbortError extends Error {
  readonly isAbort = true;
  constructor() {
    super('aborted');
    this.name = 'AbortError';
  }
}

function isAbortError(error: unknown): error is AbortError {
  return error instanceof Error && error.name === 'AbortError';
}

class StepError extends Error {
  constructor(
    readonly stepIndex: number,
    readonly inner: unknown,
  ) {
    const message = inner instanceof Error ? inner.message : String(inner);
    super(`step ${stepIndex}: ${message}`);
    this.name = 'StepError';
  }
}

export const scriptsPlugin: Plugin = {
  name: 'scripts',
  resources: [
    scriptsResource,
    scriptRunsResource,
  ],

  onRegister(context) {
    const definitionsSlice = context.store.register<ScriptsState>({
      name: 'scripts',
      initialState: {},
      persistent: true,
      stateSchema: z.record(
        z.string(),
        scriptSchema,
      ),
      reducer: createReducer<ScriptsState>({
        'scripts:created': (
          state,
          script,
        ) => {
          state[script.name] = script;
        },
        'scripts:updated': (
          state,
          script,
        ) => {
          state[script.name] = script;
        },
        'scripts:deleted': (
          state,
          { name },
        ) => {
          delete state[name];
        },
      }),
    });

    // Memory-only — cleared on restart; re-persisting "running" would be a lie (runner is gone).
    context.store.register<ScriptRunsState>({
      name: SCRIPT_RUNS_SLICE,
      initialState: {},
      persistent: false,
      reducer: createReducer<ScriptRunsState>({
        'scripts:run-started': (
          state,
          {
            name,
            startedAt,
          },
        ) => {
          state[name] = {
            name,
            status: 'running',
            startedAt,
          };
        },
        'scripts:run-completed': (
          state,
          {
            name,
            finishedAt,
          },
        ) => {
          const existing = state[name];
          state[name] = {
            name,
            status: 'success',
            startedAt: existing?.startedAt ?? finishedAt,
            finishedAt,
          };
        },
        'scripts:run-stopped': (
          state,
          {
            name,
            finishedAt,
          },
        ) => {
          const existing = state[name];
          state[name] = {
            name,
            status: 'stopped',
            startedAt: existing?.startedAt ?? finishedAt,
            finishedAt,
          };
        },
        'scripts:run-errored': (
          state,
          {
            name,
            stepIndex,
            message,
            finishedAt,
          },
        ) => {
          const existing = state[name];
          state[name] = {
            name,
            status: 'error',
            startedAt: existing?.startedAt ?? finishedAt,
            finishedAt,
            error: {
              stepIndex,
              message,
            },
          };
        },
      }),
    });

    const validator = buildScriptValidator(context.commands.envelopeSchema());

    const activeRuns = new Map<string, AbortController>();

    const scriptCeiling = (): Role => context.commands.getRequiredRole('scripts:create');

    const assertStepsWithinCeiling = (
      steps: ReadonlyArray<Record<string, unknown>>,
      name: string,
    ): void => {
      const ceiling = scriptCeiling();
      for (const step of steps) {
        const key = Object.keys(step)[0];
        if (key === undefined || key === 'scripts:sleep') {
          continue;
        }
        if (key === 'scripts:parallel') {
          const branches = (step[key] as { branches?: Record<string, unknown>[][] }).branches ?? [];
          for (const branch of branches) {
            assertStepsWithinCeiling(
              branch,
              name,
            );
          }
          continue;
        }
        const required = context.commands.getRequiredRole(key);
        if (!hasRole(
          ceiling,
          required,
        )) {
          throw context.createError({
            kind: 'forbidden',
            name: 'ScriptStepRoleExceededError',
            message: `Step '${key}' requires role '${required}', above the '${ceiling}' ceiling for scripts — admin-only commands can't run from a script.`,
            metadata: {
              name,
              command: key,
            },
          });
        }
      }
    };

    const validateSteps = (
      name: string,
      steps: ReadonlyArray<Record<string, unknown>>,
    ): void => {
      const result = z.object({ steps: z.array(validator.step) }).safeParse({ steps });
      if (!result.success) {
        throw context.createError({
          kind: 'invalid',
          name: 'ScriptStepsInvalidError',
          message: `Invalid script '${name}': ${describeIssues(result.error)}`,
          cause: result.error,
          metadata: { name },
        });
      }
      assertStepsWithinCeiling(
        steps,
        name,
      );
    };

    context.commands.register({
      name: 'scripts:create',
      description: 'Create a script. All steps are validated.',
      schema: scriptSchema,
      handler: (script) => {
        if (definitionsSlice.get()[script.name] !== undefined) {
          throw context.createError({
            kind: 'conflict',
            name: 'ScriptAlreadyExistsError',
            message: `Script '${script.name}' already exists`,
            metadata: { name: script.name },
          });
        }
        validateSteps(
          script.name,
          script.steps,
        );
        context.bus.emit(
          'scripts:created',
          script,
        );
      },
    });

    context.commands.register({
      name: 'scripts:update',
      description: 'Update a script. Only the specified fields change. The name can\'t be changed. Fails if the script is running.',
      schema: z.object({
        name: scriptNameSchema,
        patch: scriptPatchSchema,
      }),
      handler: ({
        name,
        patch,
      }) => {
        const existing = definitionsSlice.get()[name];
        if (existing === undefined) {
          throw context.createError({
            kind: 'not-found',
            name: 'ScriptNotFoundError',
            message: `Script '${name}' not found`,
            metadata: { name },
          });
        }
        if (activeRuns.has(name)) {
          throw context.createError({
            kind: 'conflict',
            name: 'ScriptRunningError',
            message: `Script '${name}' is currently running; stop it before updating`,
            metadata: { name },
          });
        }
        const merged = scriptSchema.parse(applyPatch(
          existing,
          patch,
        ));
        validateSteps(
          merged.name,
          merged.steps,
        );
        context.bus.emit(
          'scripts:updated',
          merged,
        );
      },
    });

    context.commands.register({
      name: 'scripts:delete',
      description: 'Delete a script. Fails if the script is running.',
      schema: z.object({ name: scriptNameSchema }),
      handler: ({ name }) => {
        if (definitionsSlice.get()[name] === undefined) {
          throw context.createError({
            kind: 'not-found',
            name: 'ScriptNotFoundError',
            message: `Script '${name}' not found`,
            metadata: { name },
          });
        }
        if (activeRuns.has(name)) {
          throw context.createError({
            kind: 'conflict',
            name: 'ScriptRunningError',
            message: `Script '${name}' is currently running; stop it before deleting`,
            metadata: { name },
          });
        }
        context.bus.emit(
          'scripts:deleted',
          { name },
        );
      },
    });

    const sleep = (
      args: unknown,
      signal: AbortSignal,
    ): Promise<void> => {
      const parsed = sleepArgsSchema.parse(args);
      const delayMs = resolveDelayMs(parsed);
      return new Promise<void>((
        resolve,
        reject,
      ) => {
        if (signal.aborted) {
          reject(new AbortError());
          return;
        }
        const timer = setTimeout(
          () => {
            signal.removeEventListener(
              'abort',
              onAbort,
            );
            resolve();
          },
          delayMs,
        );
        const onAbort = (): void => {
          clearTimeout(timer);
          reject(new AbortError());
        };
        signal.addEventListener(
          'abort',
          onAbort,
          { once: true },
        );
      });
    };

    const runParallel = async (
      args: unknown,
      signal: AbortSignal,
    ): Promise<void> => {
      const { branches } = z
        .object({
          branches: z.array(z.array(z.record(
            z.string(),
            z.unknown(),
          ))).min(1),
        })
        .parse(args);
      await Promise.all(branches.map((branch) => executeSteps(
        branch as Step[],
        signal,
      )));
    };

    const executeSteps = async (
      steps: ReadonlyArray<Step>,
      signal: AbortSignal,
    ): Promise<void> => {
      for (let i = 0; i < steps.length; i++) {
        if (signal.aborted) {
          throw new AbortError();
        }
        const step = steps[i]!;
        const entries = Object.entries(step);
        if (entries.length !== 1) {
          throw new StepError(
            i,
            new Error('malformed step: expected single-key envelope'),
          );
        }
        const [
          key,
          args,
        ] = entries[0]!;
        try {
          if (key === 'scripts:sleep') {
            await sleep(
              args,
              signal,
            );
          } else if (key === 'scripts:parallel') {
            await runParallel(
              args,
              signal,
            );
          } else {
            await context.commands.execute(
              step as Command,
              { maxRole: scriptCeiling() },
            );
          }
        } catch (error) {
          if (isAbortError(error)) {
            throw error;
          }
          throw new StepError(
            i,
            error,
          );
        }
      }
    };

    const runScript = async (name: string): Promise<void> => {
      const script = definitionsSlice.get()[name];
      if (script === undefined) {
        throw context.createError({
          kind: 'not-found',
          name: 'ScriptNotFoundError',
          message: `Script '${name}' not found`,
          metadata: { name },
        });
      }
      if (activeRuns.has(name)) {
        throw context.createError({
          kind: 'conflict',
          name: 'ScriptAlreadyRunningError',
          message: `Script '${name}' is already running`,
          metadata: { name },
        });
      }

      const controller = new AbortController();
      activeRuns.set(
        name,
        controller,
      );
      const startedAt = Date.now();
      context.bus.emit(
        'scripts:run-started',
        {
          name,
          startedAt,
        },
      );

      void (async () => {
        try {
          await executeSteps(
            script.steps as Step[],
            controller.signal,
          );
          context.bus.emit(
            'scripts:run-completed',
            {
              name,
              finishedAt: Date.now(),
            },
          );
        } catch (error) {
          if (isAbortError(error)) {
            context.bus.emit(
              'scripts:run-stopped',
              {
                name,
                finishedAt: Date.now(),
              },
            );
            return;
          }
          const stepIndex = error instanceof StepError ? error.stepIndex : 0;
          const inner = error instanceof StepError ? error.inner : error;
          const message = plainMessage(inner);
          context.bus.emit(
            'scripts:run-errored',
            {
              name,
              stepIndex,
              message,
              finishedAt: Date.now(),
            },
          );
        } finally {
          activeRuns.delete(name);
        }
      })();
    };

    context.commands.register({
      name: 'scripts:run',
      description: 'Start a script. Fails if the script is already running. The command doesn\'t wait for the script to finish. The resource `script-runs` contains the result.',
      schema: z.object({ name: scriptNameSchema }),
      handler: async ({ name }) => {
        await runScript(name);
      },
    });

    context.commands.register({
      name: 'scripts:stop',
      description: 'Stop a running script. Its run gets the status `stopped`. Has no effect if the script is not running.',
      schema: z.object({ name: scriptNameSchema }),
      handler: ({ name }) => {
        const controller = activeRuns.get(name);
        if (controller === undefined) {
          return;
        }
        controller.abort();
      },
    });

    context.onCleanup(() => {
      for (const controller of activeRuns.values()) {
        controller.abort();
      }
    });
  },
};
