import { cmd } from '@/core/command';
import type {
  Plugin,
  PluginContext,
} from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import type { LayerDefinition } from '@/plugins/layers';
import {
  channelRefSchema,
  variablesSchema,
  resolveDelayMs,
  withOptionalDelay,
} from '@/schemas';
import { LOCK_PAGE } from './lockPage';
import type { LockState } from './types';

export const lockStateSchema = z.object({
  locked: z.boolean(),
  channel: channelRefSchema.optional(),
  variables: variablesSchema.optional(),
});

const lockSettingsSchema = z.object({
  channel: channelRefSchema.optional().meta({
    title: 'Channel',
    description: 'Channel to show on the lock screen',
  }),
  variables: variablesSchema.optional().meta({
    title: 'Variables',
    description: 'Values that are passed to the channel on the lock screen',
  }),
});

type LockSettings = z.infer<typeof lockSettingsSchema>;

export const lockResource: ResourceDescriptor = {
  kind: 'singleton',
  name: 'lock',
  slice: 'lock',
  description: 'State of the lock screen',
};

const LOCK_COLOR = 'rgb(0, 170, 212)';

/** What the lock screen is on a display: nothing, a backdrop, or a backdrop with the lock channel over it. */
function lockLayers({
  locked,
  channel,
  variables,
}: LockState): LayerDefinition[] {
  if (!locked) {
    return [];
  }
  const backdrop: LayerDefinition = {
    name: 'backdrop',
    level: 'cover',
    interactive: true,
    background: LOCK_COLOR,
    page: 'screen/',
  };
  if (channel === undefined) {
    return [backdrop];
  }
  return [
    backdrop,
    {
      name: 'channel',
      level: 'cover',
      order: 1,
      interactive: true,
      channel,
      variables,
    },
  ];
}

function provideLockLayers(context: PluginContext): void {
  context.methods.layers.provide(
    context,
    lockLayers(context.store.slice<LockState>('lock').get()),
  );
}

export const lockPlugin: Plugin = {
  name: 'lock',
  dependencies: [
    'channels',
    'layers',
  ],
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
            variables,
          },
        ) => {
          state.locked = true;
          if (channel) {
            state.channel = channel;
            if (variables) {
              state.variables = variables;
            }
          } else {
            delete state.channel;
            delete state.variables;
          }
        },
        'lock:unlocked': (state) => {
          state.locked = false;
          delete state.channel;
          delete state.variables;
        },
        'managed-channels:deleted': (
          state,
          { name },
        ) => {
          if (state.channel === name) {
            delete state.channel;
            delete state.variables;
          }
        },
      }),
    });

    context.content.mount((app) => {
      app.get(
        '/screen/',
        (
          _request,
          reply,
        ) => reply
          .header(
            'content-type',
            'text/html; charset=utf-8',
          )
          .header(
            'cache-control',
            'no-cache',
          )
          .send(LOCK_PAGE),
      );
    });

    const settings = context.settings.register<LockSettings>(lockSettingsSchema);

    context.commands.guard(
      'managed-channels:delete',
      ({ name }) => (settings.get().channel === name
        ? `channel '${name}' is the lock screen's channel`
        : undefined),
    );

    const forgetChannel = async ({ name }: { name: string }) => {
      if (settings.get().channel === name) {
        await settings.update({
          channel: null,
          variables: null,
        });
      }
    };
    context.bus.on(
      'managed-channels:deleted',
      forgetChannel,
    );
    context.onCleanup(() => context.bus.off(
      'managed-channels:deleted',
      forgetChannel,
    ));

    const AUTO_UNLOCK_ID = 'auto-unlock';

    context.commands.register({
      name: 'lock',
      description: 'Show the lock screen. To unlock automatically, set a `duration` (for example `30min`) or a time in `until` (for example `9am`).',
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
          variables,
        } = settings.get();

        if (channel === undefined) {
          context.bus.emit(
            'lock:locked',
            {},
          );
          return;
        }

        if (context.queries.read(
          'channels:get',
          { name: channel },
        ) === undefined) {
          context.logger.warn(
            { channel },
            'lock channel is not available; it appears once it is provided',
          );
        }

        context.bus.emit(
          'lock:locked',
          {
            channel,
            variables,
          },
        );
      },
    });

    context.commands.register({
      name: 'unlock',
      description: 'Remove the lock screen',
      schema: z.object({}),
      handler: () => {
        context.scheduler.cancel(AUTO_UNLOCK_ID);
        context.bus.emit('lock:unlocked');
      },
    });
  },

  onStart(context) {
    provideLockLayers(context);
    context.onCleanup(context.store.slice<LockState>('lock').subscribe(
      (state) => state,
      () => provideLockLayers(context),
    ));
  },
};
