import type { FastifyInstance } from 'fastify';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { cmd } from '@/core/command';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { buildServer } from '@/plugins/rest-api/runtime';
import type { NotificationsState } from './types';
import { plugin as notificationsPlugin } from './index';

describe(
  'notifications over REST',
  () => {
    let harness: TestHarness | undefined;
    let api: FastifyInstance | undefined;

    beforeEach(async () => {
      harness = await createTestHarness({
        prefix: 'catode-notifications-rest-',
        plugins: [notificationsPlugin],
      });
      await notificationsPlugin.onRegister?.(harness.pluginContextFor('notifications'));
      api = await buildServer(
        harness.pluginContextFor('rest-api'),
        {
          host: '127.0.0.1',
          port: 0,
          cors: false,
          trustProxy: [],
        },
      );
      await harness.commands.execute(cmd(
        'notifications:show',
        {
          id: 'drill',
          title: 'Fire drill',
          severity: 'warning',
        },
      ));
    });

    afterEach(async () => {
      await api?.close();
      await harness?.cleanup();
    });

    it(
      'lists what is shown',
      async () => {
        const response = await api!.inject({
          method: 'GET',
          url: '/api/v1/notifications',
        });
        expect(response.statusCode).toBe(200);
        expect(response.json()).toEqual([
          {
            id: 'drill',
            title: 'Fire drill',
            severity: 'warning',
          },
        ]);
      },
    );

    it(
      'answers POST /commands with the id of a notification shown without one, which then dismisses it',
      async () => {
        const shown = await api!.inject({
          method: 'POST',
          url: '/api/v1/commands',
          payload: {
            'notifications:show': {
              title: 'Lunch',
              duration: '1m',
            },
          },
        });
        expect(shown.statusCode).toBe(200);
        const body = shown.json<{
          ok: boolean;
          result: { id: string };
        }>();
        expect(body).toStrictEqual({
          ok: true,
          result: { id: expect.any(String) as string },
        });
        expect(Object.keys(harness!.store.slice<NotificationsState>('notifications').get())).toContain(body.result.id);
        const dismissed = await api!.inject({
          method: 'DELETE',
          url: `/api/v1/notifications/${body.result.id}`,
        });
        expect(dismissed.statusCode).toBe(204);
        expect(Object.keys(harness!.store.slice<NotificationsState>('notifications').get())).toEqual(['drill']);
      },
    );

    it(
      'dismisses one by id, and answers 204 again when it is already gone',
      async () => {
        const dismiss = () => api!.inject({
          method: 'DELETE',
          url: '/api/v1/notifications/drill',
        });
        expect((await dismiss()).statusCode).toBe(204);
        expect(harness!.store.slice('notifications').get()).toEqual({});
        expect((await dismiss()).statusCode).toBe(204);
      },
    );
  },
);
