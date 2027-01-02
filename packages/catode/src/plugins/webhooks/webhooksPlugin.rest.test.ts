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
import { plugin as authPlugin } from '@/plugins/auth';
import { buildServer } from '@/plugins/rest-api/runtime';
import {
  registerAddresses,
  REST_API_URL as API,
} from '@/test-fixtures/addressesSlice';
import { counterPlugin } from '@/test-fixtures/counterPlugin';
import type { CounterState } from '@/test-fixtures/counterPlugin';
import { pairAccessClient } from '@/test-fixtures/pairAccessClient';
import type { WebhookTokensState } from './types';
import { plugin as webhooksPlugin } from './index';

const REMOTE = '203.0.113.5';

type Built = {
  harness: TestHarness;
  api: FastifyInstance;
};

async function setup(options: { auth?: boolean } = {}): Promise<Built> {
  const plugins = [
    counterPlugin,
    webhooksPlugin,
    authPlugin,
  ];
  const harness = await createTestHarness({
    prefix: 'catode-webhooks-rest-',
    plugins,
    ...(options.auth === true ? { configRaw: { auth: { enabled: true } } } : {}),
  });
  registerAddresses(harness);
  await counterPlugin.onRegister?.(harness.pluginContextFor('counter'));
  await webhooksPlugin.onRegister?.(harness.pluginContextFor('webhooks'));
  await authPlugin.onRegister?.(harness.pluginContextFor('auth'));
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
      await built!.harness.commands.execute(
        'webhooks:create',
        {
          name: 'wh',
          command: { 'counter:increment': { by: 1 } },
          ...extra,
        },
      );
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

describe(
  'the address of a webhook, with its token',
  () => {
    let built: Built | undefined;

    afterEach(async () => {
      if (built) {
        await built.api.close();
        await built.harness.cleanup();
        built = undefined;
      }
    });

    async function withWebhook(options: {
      auth?: boolean;
      enabled?: boolean;
    } = {}): Promise<string> {
      built = await setup(options);
      await built.harness.commands.execute(
        'webhooks:create',
        {
          name: 'wh',
          command: { 'counter:increment': { by: 1 } },
          ...(options.enabled === undefined ? {} : { enabled: options.enabled }),
        },
      );
      return token();
    }

    function token(): string {
      return built!.harness.store.slice<WebhookTokensState>('webhook-tokens').get().wh as string;
    }

    function count(): number {
      return built!.harness.store.slice<CounterState>('counter').get().count;
    }

    const credentialsOf = async (role: 'viewer' | 'operator') => ({
      authorization: `Bearer ${await pairAccessClient(
        built!.harness,
        role,
      )}`,
    });

    const call = (
      path: string,
      extra: Record<string, unknown> = {},
    ) => built!.api.inject({
      method: 'POST',
      url: `/api/v1/webhooks/${path}`,
      remoteAddress: REMOTE,
      ...extra,
    });

    it(
      'runs the command of the webhook',
      async () => {
        const secret = await withWebhook();
        const response = await call(`wh/trigger/${secret}`);
        expect(response.statusCode).toBe(200);
        expect(response.json()).toEqual({ ok: true });
        expect(count()).toBe(1);
      },
    );

    it(
      'runs it whatever body the caller sends',
      async () => {
        const secret = await withWebhook();
        const response = await call(
          `wh/trigger/${secret}`,
          {
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            payload: 'payload=%7B%7D',
          },
        );
        expect(response.statusCode).toBe(200);
        expect(count()).toBe(1);
      },
    );

    it(
      'needs no credentials when authentication is on, while the address without a token does',
      async () => {
        const secret = await withWebhook({ auth: true });
        expect((await call('wh/trigger')).statusCode).toBe(401);
        expect(count()).toBe(0);
        expect((await call(`wh/trigger/${secret}`)).statusCode).toBe(200);
        expect(count()).toBe(1);
      },
    );

    it(
      'answers a wrong token and a webhook that does not exist alike, and runs nothing',
      async () => {
        const secret = await withWebhook({ auth: true });
        const wrongToken = await call('wh/trigger/not-the-token');
        const noWebhook = await call(`ghost/trigger/${secret}`);
        expect(wrongToken.statusCode).toBe(404);
        expect(wrongToken.json()).toMatchObject({ error: { name: 'WebhookAddressUnknownError' } });
        expect(noWebhook.statusCode).toBe(404);
        expect(noWebhook.body).toBe(wrongToken.body);
        expect(count()).toBe(0);
      },
    );

    it(
      'opens no other route: the token is no access token',
      async () => {
        const secret = await withWebhook({ auth: true });
        const asBearer = { headers: { authorization: `Bearer ${secret}` } };
        expect((await call(
          'wh/trigger',
          asBearer,
        )).statusCode).toBe(401);
        expect((await built!.api.inject({
          method: 'GET',
          url: '/api/v1/webhooks',
          remoteAddress: REMOTE,
          ...asBearer,
        })).statusCode).toBe(401);
      },
    );

    it(
      'stops working when the token is replaced, and the new address works',
      async () => {
        const old = await withWebhook();
        await built!.harness.commands.execute(
          'webhooks:replace-token',
          { name: 'wh' },
        );
        expect((await call(`wh/trigger/${old}`)).statusCode).toBe(404);
        expect((await call(`wh/trigger/${token()}`)).statusCode).toBe(200);
        expect(count()).toBe(1);
      },
    );

    it(
      'answers 403 for a disabled webhook and runs nothing',
      async () => {
        const secret = await withWebhook({ enabled: false });
        const response = await call(`wh/trigger/${secret}`);
        expect(response.statusCode).toBe(403);
        expect(count()).toBe(0);
      },
    );

    it(
      'is the computed field `address` of the webhook for an operator, and not stored with it',
      async () => {
        const secret = await withWebhook({ auth: true });
        const address = `${API}/webhooks/wh/trigger/${secret}`;
        const read = async (
          role: 'viewer' | 'operator',
          path: string,
        ) => built!.api.inject({
          method: 'GET',
          url: `/api/v1/webhooks${path}`,
          remoteAddress: REMOTE,
          headers: await credentialsOf(role),
        });
        expect((await read(
          'operator',
          '/wh',
        )).json()).toEqual({
          name: 'wh',
          command: { 'counter:increment': { by: 1 } },
          enabled: true,
          address,
        });
        expect((await read(
          'operator',
          '',
        )).json()).toMatchObject([{ address }]);
        for (const path of [
          '/wh',
          '',
        ]) {
          const viewer = await read(
            'viewer',
            path,
          );
          expect(viewer.statusCode).toBe(200);
          expect(viewer.body).not.toContain(secret);
        }
        expect(built!.harness.store.slice('webhooks').get()).toEqual({
          wh: {
            name: 'wh',
            command: { 'counter:increment': { by: 1 } },
            enabled: true,
          },
        });
      },
    );

    it(
      'is in the answer to the request that creates the webhook',
      async () => {
        built = await setup();
        const response = await built.api.inject({
          method: 'POST',
          url: '/api/v1/webhooks',
          payload: {
            name: 'wh',
            command: { 'counter:increment': { by: 1 } },
          },
        });
        expect(response.statusCode).toBe(201);
        expect(response.json()).toMatchObject({
          name: 'wh',
          address: `${API}/webhooks/wh/trigger/${token()}`,
        });
      },
    );

    it(
      'is read by an operator and not by a viewer',
      async () => {
        const secret = await withWebhook({ auth: true });
        const read = async (role: 'viewer' | 'operator') => built!.api.inject({
          method: 'POST',
          url: '/api/v1/queries',
          remoteAddress: REMOTE,
          headers: await credentialsOf(role),
          payload: { 'webhooks:address': { name: 'wh' } },
        });
        const viewer = await read('viewer');
        expect(viewer.statusCode).toBe(403);
        expect(viewer.body).not.toContain(secret);
        const operator = await read('operator');
        expect(operator.statusCode).toBe(200);
        expect(operator.json()).toEqual({ result: `${API}/webhooks/wh/trigger/${secret}` });
      },
    );

    it(
      'is replaced through the action of the resource, which answers with the new address',
      async () => {
        const old = await withWebhook();
        const response = await call('wh/replace-token');
        expect(response.statusCode).toBe(200);
        expect(response.json()).toEqual({
          ok: true,
          result: `${API}/webhooks/wh/trigger/${token()}`,
        });
        expect(token()).not.toBe(old);
      },
    );
  },
);
