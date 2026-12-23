import { cmd } from '@/core/command';
import type { Plugin } from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import { findChannel } from '@/plugins/channels';
import {
  channelNameSchema,
  envSchema,
  resolveDelayMs,
  withOptionalDelay,
} from '@/schemas';
import type { LockState } from './types';

export const lockStateSchema = z.object({
  locked: z.boolean(),
  channel: channelNameSchema.optional(),
  env: envSchema.optional(),
});

const lockSettingsSchema = z.object({
  channel: channelNameSchema.optional().meta({
    title: 'Channel',
    description: 'Channel to use as lock screen',
  }),
  env: envSchema.optional().meta({
    title: 'Env',
    description: 'Variables to pass to lock screen channel',
  }),
});

type LockSettings = z.infer<typeof lockSettingsSchema>;

export const lockResource: ResourceDescriptor = {
  kind: 'singleton',
  name: 'lock',
  slice: 'lock',
  description: 'Lock-screen state (locked flag + resolved channel/env)',
};

export const lockPlugin: Plugin = {
  name: 'lock',
  dependencies: ['channels'],
  resources: [lockResource],
  rendererSlices: ['lock'],

  onRegister(context) {
    context.store.register<LockState>({
      name: 'lock',
      initialState: {
        locked: false,
      },
      persistent: true,
      stateSchema: lockStateSchema,
      reducer: createReducer<LockState>({
        'lock:locked': (
          state,
          {
            channel,
            env,
          },
        ) => {
          state.locked = true;
          if (channel) {
            state.channel = channel;
            if (env) {
              state.env = env;
            }
          } else {
            delete state.channel;
            delete state.env;
          }
        },
        'lock:unlocked': (state) => {
          state.locked = false;
          delete state.channel;
          delete state.env;
        },
        'channels:deleted': (
          state,
          { name },
        ) => {
          if (state.channel === name) {
            delete state.channel;
            delete state.env;
          }
        },
      }),
    });

    const settings = context.settings.register<LockSettings>(lockSettingsSchema);

    context.commands.guard(
      'channels:delete',
      ({ name }) => (settings.get().channel === name
        ? `channel '${name}' is the lock screen's channel`
        : undefined),
    );

    const forgetChannel = async ({ name }: { name: string }) => {
      if (settings.get().channel === name) {
        await settings.update({
          channel: null,
          env: null,
        });
      }
    };
    context.bus.on(
      'channels:deleted',
      forgetChannel,
    );
    context.onCleanup(() => context.bus.off(
      'channels:deleted',
      forgetChannel,
    ));

    const AUTO_UNLOCK_ID = 'lock:auto-unlock';

    context.commands.register({
      name: 'lock',
      description: 'Display the configured lock-screen channel. Optionally pass `duration` (e.g. "30min") or `until` (e.g. "9am") to auto-unlock.',
      schema: withOptionalDelay({}),
      handler: ({
        duration,
        until,
      }) => {
        const delayMs = duration != null || until != null
          ? resolveDelayMs({
              duration,
              until,
            })
          : undefined;

        context.scheduler.cancel(AUTO_UNLOCK_ID);

        if (delayMs !== undefined) {
          context.scheduler.scheduleOnce({
            id: AUTO_UNLOCK_ID,
            delayMs,
            command: cmd(
              'unlock',
              {},
            ),
            persistence: 'catchup', // fire immediately if missed — "be unlocked by X" is the intent
          });
        }

        const {
          channel,
          env,
        } = settings.get();

        if (channel === undefined) {
          context.bus.emit(
            'lock:locked',
            {},
          );
          return;
        }

        const channelDefinition = findChannel(
          context.store,
          channel,
        );
        if (channelDefinition === undefined) {
          context.logger.error(
            { channel },
            'lock channel from settings not found; locking without channel',
          );
          context.bus.emit(
            'lock:locked',
            {},
          );
          return;
        }

        context.bus.emit(
          'lock:locked',
          {
            channel,
            env,
          },
        );
      },
    });

    context.commands.register({
      name: 'unlock',
      description: 'Remove lock overlay',
      schema: z.object({}),
      handler: () => {
        context.scheduler.cancel(AUTO_UNLOCK_ID);
        context.bus.emit('lock:unlocked');
      },
    });
  },
};
