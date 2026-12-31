import { createCommand } from '@/core/command';
import type { Plugin } from '@/core/plugin';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import {
  channelRefSchema,
  variablesSchema,
  nameSchema,
  outputNameSchema,
  resolveDelayMs,
  withDelay,
} from '@/schemas';
import { registerOutputsRestRoutes } from './restRoutes';
import type { OutputsState } from './types';

const FLASH_PREFIX = 'flash:';

// The output a flash is laid over: never itself a `flash:` name.
const flashedOutputNameSchema = nameSchema('output name');

export const outputStateSchema = z.object({
  channel: channelRefSchema,
  variables: variablesSchema.optional(),
});

export const displaySchema = z.object({
  output: outputNameSchema,
  channel: channelRefSchema.nullable(),
  variables: variablesSchema.optional(),
});

export const flashSchema = withDelay({
  output: flashedOutputNameSchema,
  channel: channelRefSchema,
  variables: variablesSchema.optional(),
});

function outputsShowing(
  state: OutputsState,
  channel: string,
): string[] {
  return Object.keys(state).filter((output) => state[output]!.channel === channel);
}

function describeOutput(output: string): string {
  return output.startsWith(FLASH_PREFIX)
    ? `output '${output.slice(FLASH_PREFIX.length)}' as a flash`
    : `output '${output}'`;
}

export const outputsPlugin: Plugin = {
  name: 'outputs',
  dependencies: ['channels'],
  httpRoutes: registerOutputsRestRoutes,
  rendererSlices: ['outputs'],

  onRegister(context) {
    const requireChannel = (name: string) => {
      const channel = context.queries.read(
        'channels:get',
        { name },
      );
      if (channel === undefined) {
        throw context.createError({
          kind: 'not-found',
          name: 'ChannelNotFoundError',
          message: `Channel '${name}' not found`,
          metadata: { name },
        });
      }
      return channel;
    };

    const slice = context.store.register<OutputsState>({
      name: 'outputs',
      initialState: {},
      persistent: true,
      stateSchema: z.record(
        outputNameSchema,
        outputStateSchema,
      ),
      reducer: createReducer<OutputsState>({
        'outputs:displayed': (
          state,
          {
            output,
            channel,
            variables,
          },
        ) => {
          if (channel === null) {
            delete state[output];
            return;
          }
          state[output] = { channel };
          if (variables !== undefined) {
            state[output].variables = variables;
          }
        },
        'managed-channels:deleted': (
          state,
          { name },
        ) => {
          for (const output of outputsShowing(
            state,
            name,
          )) {
            delete state[output];
          }
        },
      }),
    });

    context.commands.guard(
      'managed-channels:delete',
      ({ name }) => {
        const outputs = outputsShowing(
          slice.get(),
          name,
        );
        return outputs.length > 0
          ? `channel '${name}' is on ${outputs.map(describeOutput).join(', ')}`
          : undefined;
      },
    );

    const flashTimerId = (flashOutput: string): string => `flash:${flashOutput}`;

    context.commands.register({
      name: 'outputs:display',
      description: 'Assign a channel to an output. Set `channel` to `null` to clear the output.',
      schema: displaySchema,
      handler: ({
        output,
        channel,
        variables,
      }) => {
        if (output.startsWith(FLASH_PREFIX)) {
          context.scheduler.cancel(flashTimerId(output));
        }
        if (channel === null) {
          context.bus.emit(
            'outputs:displayed',
            {
              output,
              channel: null,
            },
          );
          return;
        }
        requireChannel(channel);
        context.bus.emit(
          'outputs:displayed',
          {
            output,
            channel,
            variables,
          },
        );
      },
    });

    context.commands.register({
      name: 'outputs:flash',
      description: 'Show a channel on an output for a `duration` (for example `90s` or `1h`) or `until` a time (for example `16:00` or `midnight`)',
      schema: flashSchema,
      handler: ({
        output,
        channel,
        variables,
        duration,
        until,
      }) => {
        const delayMs = resolveDelayMs({
          duration,
          until,
        });
        requireChannel(channel);
        const flashOutput = `${FLASH_PREFIX}${output}`;
        context.scheduler.cancel(flashTimerId(flashOutput));

        context.bus.emit(
          'outputs:displayed',
          {
            output: flashOutput,
            channel,
            variables,
          },
        );

        context.scheduler.scheduleOnce({
          id: flashTimerId(flashOutput),
          delayMs,
          command: createCommand(
            'outputs:cancel-flash',
            { output },
          ),
          persistence: 'memory',
        });
      },
    });

    context.commands.register({
      name: 'outputs:cancel-flash',
      description: 'End the active flash on an output',
      schema: z.object({ output: flashedOutputNameSchema }),
      handler: ({ output }) => {
        const flashOutput = `${FLASH_PREFIX}${output}`;
        context.scheduler.cancel(flashTimerId(flashOutput));
        if (slice.get()[flashOutput] !== undefined) {
          context.bus.emit(
            'outputs:displayed',
            {
              output: flashOutput,
              channel: null,
            },
          );
        }
      },
    });

    context.commands.register({
      name: 'outputs:refresh',
      description: 'Reload the page on an output',
      schema: z.object({ output: outputNameSchema }),
      handler: ({ output }) => {
        if (slice.get()[output] === undefined) {
          throw context.createError({
            kind: 'not-found',
            name: 'OutputNotDisplayingError',
            message: `No channel displayed on '${output}' to refresh`,
            metadata: { output },
          });
        }
        context.bus.emit(
          'outputs:refreshed',
          { output },
        );
      },
    });
  },

  // Clear persisted flash entries: the scheduler timer that would have cleared them is gone after restart.
  onStart(context) {
    const state = context.store.slice<OutputsState>('outputs').get();
    for (const output of Object.keys(state)) {
      if (output.startsWith(FLASH_PREFIX)) {
        context.bus.emit(
          'outputs:displayed',
          {
            output,
            channel: null,
          },
        );
      }
    }
  },
};
