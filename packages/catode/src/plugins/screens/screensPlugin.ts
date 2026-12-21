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
  screenNameSchema,
  withDelay,
} from '@/schemas';
import { registerScreensRestRoutes } from './restRoutes';
import type { ScreensState } from './types';

const FLASH_PREFIX = 'flash:';

export const screenStateSchema = z.object({
  channel: channelNameSchema,
  env: envSchema.optional(),
});

export const screensPlugin: Plugin = {
  name: 'screens',
  dependencies: ['channels'],
  httpRoutes: registerScreensRestRoutes,
  rendererSlices: ['screens'],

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

    const slice = context.store.register<ScreensState>({
      name: 'screens',
      initialState: {},
      persistent: true,
      stateSchema: z.record(
        z.string(),
        screenStateSchema,
      ),
      reducer: createReducer<ScreensState>({
        'screens:displayed': (
          state,
          {
            screen,
            channel,
            env,
          },
        ) => {
          if (channel === null) {
            delete state[screen];
            return;
          }
          state[screen] = { channel };
          if (env !== undefined) {
            state[screen].env = env;
          }
        },
      }),
    });

    const flashTimerId = (flashScreen: string): string => `screens:flash:${flashScreen}`;

    context.commands.register({
      name: 'screens:display',
      description: 'Assign a channel to a screen, or clear it (channel=null)',
      schema: z.object({
        screen: screenNameSchema,
        channel: channelNameSchema.nullable(),
        env: envSchema.optional(),
      }),
      handler: ({
        screen,
        channel,
        env,
      }) => {
        if (screen.startsWith(FLASH_PREFIX)) {
          context.scheduler.cancel(flashTimerId(screen));
        }
        if (channel === null) {
          context.bus.emit(
            'screens:displayed',
            {
              screen,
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
          'screens:displayed',
          {
            screen,
            channel,
            env: mergedEnv,
          },
        );
      },
    });

    context.commands.register({
      name: 'screens:flash',
      description: 'Display a channel on the flash:<screen> sibling until a `duration` (e.g. "1h", "90s") elapses or `until` (e.g. "16:00", "midnight") is reached',
      schema: withDelay({
        screen: screenNameSchema,
        channel: channelNameSchema,
        env: envSchema.optional(),
      }),
      handler: ({
        screen,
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
        const flashScreen = `${FLASH_PREFIX}${screen}`;
        context.scheduler.cancel(flashTimerId(flashScreen));

        context.bus.emit(
          'screens:displayed',
          {
            screen: flashScreen,
            channel,
            env: mergeEnv(
              channelDefinition.env,
              env,
            ),
          },
        );

        context.scheduler.scheduleOnce({
          id: flashTimerId(flashScreen),
          delayMs,
          command: cmd(
            'screens:cancel-flash',
            { screen },
          ),
          persistence: 'memory',
        });
      },
    });

    context.commands.register({
      name: 'screens:cancel-flash',
      description: 'Cancel an active flash on a screen',
      schema: z.object({ screen: screenNameSchema }),
      handler: ({ screen }) => {
        const flashScreen = `${FLASH_PREFIX}${screen}`;
        context.scheduler.cancel(flashTimerId(flashScreen));
        if (slice.get()[flashScreen] !== undefined) {
          context.bus.emit(
            'screens:displayed',
            {
              screen: flashScreen,
              channel: null,
            },
          );
        }
      },
    });

    context.commands.register({
      name: 'screens:refresh',
      description: 'Reload the renderer\'s webview for a screen (same channel and env)',
      schema: z.object({ screen: screenNameSchema }),
      handler: ({ screen }) => {
        if (slice.get()[screen] === undefined) {
          throw context.createError({
            name: 'ScreenNotDisplayingError',
            message: `No channel displayed on '${screen}' to refresh`,
            metadata: { screen },
          });
        }
        context.bus.emit(
          'screens:refreshed',
          { screen },
        );
      },
    });
  },

  // Clear persisted flash entries: the scheduler timer that would have cleared them is gone after restart.
  onStart(context) {
    const state = context.store.slice<ScreensState>('screens').get();
    for (const screen of Object.keys(state)) {
      if (screen.startsWith(FLASH_PREFIX)) {
        context.bus.emit(
          'screens:displayed',
          {
            screen,
            channel: null,
          },
        );
      }
    }
  },
};
