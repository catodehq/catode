import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { z } from '@/core/zod';
import { createSessionPlugins } from '@/test-fixtures/sessionPlugins';
import { buildServer } from './runtime';

type Api = Awaited<ReturnType<typeof buildServer>>;
type InjectResponse = Awaited<ReturnType<Api['inject']>>;

describe(
  'rest-api, a command whose handler calls a method',
  () => {
    let harness: TestHarness;
    let api: Api;

    const execute = (payload: Record<string, unknown>): Promise<InjectResponse> => api.inject({
      method: 'POST',
      url: '/api/v1/commands',
      payload,
    });

    beforeEach(async () => {
      harness = await createTestHarness({ prefix: 'catode-restapi-methods-' });
      const { consumer } = createSessionPlugins();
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
      'answers 500 when no plugin registered the method',
      async () => {
        const response = await execute({ 'acme-user:send': { text: 'hello' } });
        expect(response.statusCode).toBe(500);
        expect(response.json()).toMatchObject({
          error: {
            name: 'MethodNotRegisteredError',
            code: 'method_not_registered',
            message: 'No plugin registered a method \'acme:session\'',
            statusCode: 500,
          },
        });
      },
    );

    it(
      'answers 500 without issues when the method rejects the args the handler passed',
      async () => {
        harness.methods.register({
          name: 'acme:session',
          schema: z.object({ account: z.number() }),
          handler: () => undefined,
        });
        const response = await execute({ 'acme-user:send': { text: 'hello' } });
        expect(response.statusCode).toBe(500);
        const { error } = response.json<{ error: Record<string, unknown> }>();
        expect(error).toMatchObject({
          name: 'MethodArgsRejectedError',
          statusCode: 500,
        });
        expect(error).not.toHaveProperty('issues');
      },
    );
  },
);
