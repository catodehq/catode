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
import { counterPlugin } from '@/test-fixtures/counterPlugin';
import type { CounterState } from '@/test-fixtures/counterPlugin';
import { plugin as webhooksPlugin } from './index';

type Built = {
  harness: TestHarness;
  api: FastifyInstance;
};

async function setup(): Promise<Built> {
  const plugins = [
    counterPlugin,
    webhooksPlugin,
  ];
  const harness = await createTestHarness({
    prefix: 'catode-webhooks-rest-',
    plugins,
  });
  await counterPlugin.onRegister?.(harness.pluginContextFor('counter'));
  await webhooksPlugin.onRegister?.(harness.pluginContextFor('webhooks'));
  const api = await buildServer(
    harness.pluginContextFor('rest-api'),
    {
      host: '127.0.0.1',
      port: 0,
      cors: false,
      trustProxy: [],
    },
  );
  return {
    harness,
    api,
  };
}

const TRIGGER = '/api/v1/webhooks/wh/trigger';

describe(
  'WebhooksPlugin trigger route',
  () => {
    let built: Built | undefined;

    beforeEach(async () => {
      built = await setup();
    });

    afterEach(async () => {
      if (built) {
        await built.api.close();
        await built.harness.cleanup();
        built = undefined;
      }
    });

    async function createWebhook(extra: Record<string, unknown> = {}): Promise<void> {
      await built!.harness.commands.execute(cmd(
        'webhooks:create',
        {
          name: 'wh',
          command: { 'counter:increment': { by: 1 } },
          ...extra,
        },
      ));
    }

    function count(): number {
      return built!.harness.store.slice<CounterState>('counter').get().count;
    }

    it(
      'fires the stored command and returns 200',
      async () => {
        await createWebhook();
        const response = await built!.api.inject({
          method: 'POST',
          url: TRIGGER,
        });
        expect(response.statusCode).toBe(200);
        expect(response.json()).toEqual({ ok: true });
        expect(count()).toBe(1);
      },
    );

    it(
      'returns 404 for an unknown webhook',
      async () => {
        const response = await built!.api.inject({
          method: 'POST',
          url: '/api/v1/webhooks/ghost/trigger',
        });
        expect(response.statusCode).toBe(404);
        expect((response.json() as { error: { name: string } }).error.name).toBe('WebhookNotFoundError');
      },
    );

    it(
      'returns 403 for a disabled webhook and does not fire',
      async () => {
        await createWebhook({ enabled: false });
        const response = await built!.api.inject({
          method: 'POST',
          url: TRIGGER,
        });
        expect(response.statusCode).toBe(403);
        expect((response.json() as { error: { name: string } }).error.name).toBe('WebhookForbiddenError');
        expect(count()).toBe(0);
      },
    );

    it(
      'answers 400 with the issue under `command` when the stored command is not one the gateway has',
      async () => {
        const response = await built!.api.inject({
          method: 'POST',
          url: '/api/v1/webhooks',
          payload: {
            name: 'typo',
            command: { 'counter:incremnt': {} },
          },
        });
        expect(response.statusCode).toBe(400);
        expect(response.json()).toMatchObject({
          error: {
            name: 'WebhookCommandInvalidError',
            code: 'webhook_command_invalid',
            issues: [
              {
                in: 'body',
                path: [
                  'command',
                  'counter:incremnt',
                ],
                message: 'Unknown command',
              },
            ],
          },
        });
      },
    );
  },
);
