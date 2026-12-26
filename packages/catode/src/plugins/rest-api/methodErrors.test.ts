import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { createSessionPlugins } from '@/test-fixtures/sessionPlugins';
import { buildServer } from './runtime';

type Api = Awaited<ReturnType<typeof buildServer>>;

describe(
  'rest-api, a command whose handler calls a method',
  () => {
    let harness: TestHarness;
    let api: Api;

    beforeEach(async () => {
      const {
        provider,
        consumer,
      } = createSessionPlugins();
      harness = await createTestHarness({
        prefix: 'catode-restapi-methods-',
        plugins: [
          provider,
          consumer,
        ],
      });
      await consumer.onRegister?.(harness.pluginContextFor(consumer.name));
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
      await api.close();
      await harness.cleanup();
    });

    it(
      'answers 500 when the plugin has provided no methods',
      async () => {
        const response = await api.inject({
          method: 'POST',
          url: '/api/v1/commands',
          payload: { 'acme-user:send': { text: 'hello' } },
        });
        expect(response.statusCode).toBe(500);
        expect(response.json()).toMatchObject({
          error: {
            name: 'MethodsNotProvidedError',
            code: 'methods_not_provided',
            message: 'Plugin \'acme\' has provided no methods. A plugin that calls them lists \'acme\' in its dependencies',
            statusCode: 500,
          },
        });
      },
    );
  },
);
