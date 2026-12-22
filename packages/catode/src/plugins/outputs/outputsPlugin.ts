import { cmd } from '@/core/command';
import type { Plugin } from '@/core/plugin';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import {
  findChannel,
  mergeEnv,
} from '@/plugins/channels';
import {
  channelNameSchema,
  envSchema,
  resolveDelayMs,
  outputNameSchema,
  withDelay,
} from '@/schemas';
import { registerOutputsRestRoutes } from './restRoutes';
import type { OutputsState } from './types';

const FLASH_PREFIX = 'flash:';

export const outputStateSchema = z.object({
  channel: channelNameSchema,
  env: envSchema.optional(),
});

export const outputsPlugin: Plugin = {
  name: 'outputs',
  dependencies: ['channels'],
  httpRoutes: registerOutputsRestRoutes,
  rendererSlices: ['outputs'],

  onRegister(context) {
    const requireChannel = (name: string) => {
      const channel = findChannel(
        context.store,
        name,
      );
      if (channel === undefined) {
        throw context.createError({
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
        z.string(),
        outputStateSchema,
      ),
      reducer: createReducer<OutputsState>({
        'outputs:displayed': (
          state,
          {
            output,
            channel,
            env,
          },
        ) => {
          if (channel === null) {
            delete state[output];
            return;
          }
          state[output] = { channel };
          if (env !== undefined) {
            state[output].env = env;
          }
        },
      }),
    });

    const flashTimerId = (flashOutput: string): string => `outputs:flash:${flashOutput}`;

    context.commands.register({
      name: 'outputs:display',
      description: 'Assign a channel to an output, or clear it (channel=null)',
      schema: z.object({
        output: outputNameSchema,
        channel: channelNameSchema.nullable(),
        env: envSchema.optional(),
      }),
      handler: ({
        output,
        channel,
        env,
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
        const channelDefinition = requireChannel(channel);
        const mergedEnv = mergeEnv(
          channelDefinition.env,
          env,
        );
        context.bus.emit(
          'outputs:displayed',
          {
            output,
            channel,
            env: mergedEnv,
          },
        );
      },
    });

    context.commands.register({
      name: 'outputs:flash',
      description: 'Display a channel on the flash:<output> sibling until a `duration` (e.g. "1h", "90s") elapses or `until` (e.g. "16:00", "midnight") is reached',
      schema: withDelay({
        output: outputNameSchema,
        channel: channelNameSchema,
        env: envSchema.optional(),
      }),
      handler: ({
        output,
        channel,
        env,
        duration,
        until,
      }) => {
        const delayMs = resolveDelayMs({
          duration,
          until,
        });
        const channelDefinition = requireChannel(channel);
        const flashOutput = `${FLASH_PREFIX}${output}`;
        context.scheduler.cancel(flashTimerId(flashOutput));

        context.bus.emit(
          'outputs:displayed',
          {
            output: flashOutput,
            channel,
            env: mergeEnv(
              channelDefinition.env,
              env,
            ),
          },
        );

        context.scheduler.scheduleOnce({
          id: flashTimerId(flashOutput),
          delayMs,
          command: cmd(
            'outputs:cancel-flash',
            { output },
          ),
          persistence: 'memory',
        });
      },
    });

    context.commands.register({
      name: 'outputs:cancel-flash',
      description: 'Cancel an active flash on an output',
      schema: z.object({ output: outputNameSchema }),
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
      description: 'Reload the renderer\'s webview for an output (same channel and env)',
      schema: z.object({ output: outputNameSchema }),
      handler: ({ output }) => {
        if (slice.get()[output] === undefined) {
          throw context.createError({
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
