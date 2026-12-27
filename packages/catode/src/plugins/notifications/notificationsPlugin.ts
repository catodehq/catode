import { randomUUID } from 'node:crypto';
import { cmd } from '@/core/command';
import { serveDirectory } from '@/core/content';
import { bundledPageDirectory } from '@/core/content/bundledPage';
import type {
  Plugin,
  PluginContext,
} from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import type { LayerDefinition } from '@/plugins/layers';
import {
  nameSchema,
  resolveDelayMs,
  withOptionalDelay,
} from '@/schemas';
import type {
  Notification,
  NotificationsState,
} from './types';

const severitySchema = z.enum([
  'info',
  'success',
  'warning',
  'error',
]);

const notificationIdSchema = nameSchema('notification id');

export const notificationSchema = z.object({
  id: notificationIdSchema,
  title: z.string().optional(),
  body: z.string().optional(),
  severity: severitySchema.optional(),
  image: z.string().optional(),
  fullscreen: z.boolean().optional(),
  emergency: z.boolean().optional(),
});

const autoCancelTimerId = (id: string): string => `notifications:auto-cancel:${id}`;

export const notificationsResource: ResourceDescriptor = {
  name: 'notifications',
  slice: 'notifications',
  key: 'id',
  description: 'Notifications currently shown',
  keySchema: notificationIdSchema,
  commands: { delete: 'notifications:cancel' },
};

const PAGE = 'index.html';

const PAGE_SLICES = [
  'notifications',
  'lock',
];

/**
 * The two stacks of notifications on a display, there only while there is a notification:
 * one above the layouts, and one above a lock screen for the emergency ones.
 */
function notificationLayers(state: NotificationsState): LayerDefinition[] {
  if (Object.keys(state).length === 0) {
    return [];
  }
  return [
    {
      name: 'toasts',
      page: PAGE,
      slices: PAGE_SLICES,
      env: { emergency: false },
    },
    {
      name: 'emergency',
      level: 'alert',
      page: PAGE,
      slices: PAGE_SLICES,
      env: { emergency: true },
    },
  ];
}

function provideNotificationLayers(context: PluginContext): void {
  context.methods.layers.provide(
    context,
    notificationLayers(context.store.slice<NotificationsState>('notifications').get()),
  );
}

export const notificationsPlugin: Plugin = {
  name: 'notifications',
  dependencies: ['layers'],
  resources: [notificationsResource],
  rendererSlices: ['notifications'],

  onRegister(context) {
    context.content.mount(async (app) => serveDirectory(
      app,
      await bundledPageDirectory('notifications'),
    ));

    const slice = context.store.register<NotificationsState>({
      name: 'notifications',
      initialState: {},
      persistent: true,
      stateSchema: z.record(
        z.string(),
        notificationSchema,
      ),
      reducer: createReducer<NotificationsState>({
        'notifications:shown': (
          state,
          { notification },
        ) => {
          state[notification.id] = notification;
        },
        'notifications:cancelled': (
          state,
          { id },
        ) => {
          delete state[id];
        },
      }),
    });

    context.commands.register({
      name: 'notifications:show',
      description: 'Show (or replace) a notification. Optional `duration` (e.g. "30s") or `until` (e.g. "5pm") schedules auto-dismiss. `id` is required for sticky notifications (so the caller can cancel them); for self-clearing notifications `id` may be omitted and the system generates one. Returns `{ id }`.',
      schema: withOptionalDelay({
        id: notificationIdSchema.optional(),
        title: z.string().optional(),
        body: z.string().optional(),
        severity: severitySchema.default('info'),
        image: z.string().optional(),
        fullscreen: z.boolean().optional(),
        emergency: z.boolean().optional(),
      }).refine(
        (value) => value.id != null || value.duration != null || value.until != null,
        { message: '`id` is required for sticky notifications (no `duration`/`until`); a self-clearing notification may omit `id` and let the system generate one' },
      ),
      handler: ({
        id,
        title,
        body,
        severity,
        image,
        fullscreen,
        emergency,
        duration,
        until,
      }) => {
        const resolvedId = id ?? randomUUID();
        const delayMs = duration != null || until != null
          ? resolveDelayMs({
              duration,
              until,
            })
          : undefined;

        context.scheduler.cancel(autoCancelTimerId(resolvedId));

        if (delayMs !== undefined) {
          context.scheduler.scheduleOnce({
            id: autoCancelTimerId(resolvedId),
            delayMs,
            command: cmd(
              'notifications:cancel',
              { id: resolvedId },
            ),
            persistence: 'catchup', // fire immediately if missed — stale notifications hanging around is the worst outcome
          });
        }

        // exactOptionalPropertyTypes: omit keys rather than setting them to undefined
        const notification: Notification = {
          id: resolvedId,
          severity,
          ...(title !== undefined && { title }),
          ...(body !== undefined && { body }),
          ...(image !== undefined && { image }),
          ...(fullscreen !== undefined && { fullscreen }),
          ...(emergency !== undefined && { emergency }),
        };

        context.bus.emit(
          'notifications:shown',
          { notification },
        );
        return { id: resolvedId };
      },
    });

    context.commands.register({
      name: 'notifications:cancel',
      description: 'Dismiss a notification by id. No-op if the id is not active.',
      schema: z.object({ id: notificationIdSchema }),
      handler: ({ id }) => {
        context.scheduler.cancel(autoCancelTimerId(id));
        if (slice.get()[id] === undefined) {
          return;
        }
        context.bus.emit(
          'notifications:cancelled',
          { id },
        );
      },
    });
  },

  onStart(context) {
    provideNotificationLayers(context);
    context.onCleanup(context.store.slice<NotificationsState>('notifications').subscribe(
      (state) => Object.keys(state).length === 0,
      () => provideNotificationLayers(context),
    ));
  },
};
