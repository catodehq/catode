import type { FastifyInstance } from 'fastify';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { plugin as notificationsPlugin } from '@/plugins/notifications';
import { buildServer } from '@/plugins/rest-api/runtime';
import { plugin as scriptsPlugin } from './index';

describe(
  'scripts over REST',
  () => {
    let harness: TestHarness | undefined;
    let api: FastifyInstance | undefined;

    const create = (steps: unknown[]) => api!.inject({
      method: 'POST',
      url: '/api/v1/scripts',
      payload: {
        name: 'greet',
        steps,
      },
    });

    beforeEach(async () => {
      const plugins = [
        notificationsPlugin,
        scriptsPlugin,
      ];
      harness = await createTestHarness({
        prefix: 'catode-scripts-rest-',
        plugins,
      });
      for (const plugin of plugins) {
        await plugin.onRegister?.(harness.pluginContextFor(plugin.name));
      }
      api = await buildServer(
        harness.pluginContextFor('rest-api'),
        {
          host: '127.0.0.1',
          port: 0,
          cors: false,
          trustProxy: [],
        },
      );
    });

    afterEach(async () => {
      await api?.close();
      await harness?.cleanup();
    });

    it(
      'creates, lists, updates and deletes a script',
      async () => {
        const steps = [
          {
            'notifications:show': {
              id: 'hello',
              title: 'Hello',
            },
          },
        ];
        const created = await create(steps);
        expect(created.statusCode).toBe(201);
        expect(created.json()).toEqual({
          name: 'greet',
          steps,
        });

        const updated = await api!.inject({
          method: 'PATCH',
          url: '/api/v1/scripts/greet',
          payload: { description: 'Says hello' },
        });
        expect(updated.statusCode).toBe(200);

        const listed = await api!.inject({
          method: 'GET',
          url: '/api/v1/scripts',
        });
        expect(listed.json()).toEqual([
          {
            name: 'greet',
            description: 'Says hello',
            steps,
          },
        ]);

        const removed = await api!.inject({
          method: 'DELETE',
          url: '/api/v1/scripts/greet',
        });
        expect(removed.statusCode).toBe(204);
      },
    );

    it(
      'names the step that is wrong, under `steps`',
      async () => {
        const response = await create([
          {
            'notifications:show': {
              id: 'hello',
              title: 'Hello',
            },
          },
          { 'notifications:shwo': {} },
        ]);
        expect(response.statusCode).toBe(400);
        expect(response.json().error).toMatchObject({
          code: 'script_steps_invalid',
          message: 'Invalid script \'greet\': steps.1.notifications:shwo: Unknown command',
          issues: [
            {
              in: 'body',
              path: [
                'steps',
                '1',
                'notifications:shwo',
              ],
              message: 'Unknown command',
            },
          ],
        });
      },
    );

    it(
      'serves the last run of a script',
      async () => {
        await create([
          {
            'notifications:show': {
              id: 'hello',
              title: 'Hello',
            },
          },
        ]);
        await harness!.commands.execute({ 'scripts:run': { name: 'greet' } });
        await expect.poll(async () => (await api!.inject({
          method: 'GET',
          url: '/api/v1/script-runs/greet',
        })).json()).toMatchObject({
          name: 'greet',
          status: 'success',
        });
      },
    );

    it(
      'answers 409 for a run, an update and a delete while the script runs',
      async () => {
        await create([{ 'scripts:sleep': { duration: '1h' } }]);
        const run = () => api!.inject({
          method: 'POST',
          url: '/api/v1/scripts/greet/run',
        });
        expect((await run()).statusCode).toBe(200);

        const again = await run();
        expect(again.statusCode).toBe(409);
        expect(again.json().error.code).toBe('script_already_running');
        const updated = await api!.inject({
          method: 'PATCH',
          url: '/api/v1/scripts/greet',
          payload: { description: 'later' },
        });
        expect(updated.statusCode).toBe(409);
        expect(updated.json().error.code).toBe('script_running');
        expect((await api!.inject({
          method: 'DELETE',
          url: '/api/v1/scripts/greet',
        })).statusCode).toBe(409);

        expect((await api!.inject({
          method: 'POST',
          url: '/api/v1/scripts/greet/stop',
        })).statusCode).toBe(200);
      },
    );
  },
);
