import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import {
  registerAddresses,
  REST_API_URL as API,
} from '@/test-fixtures/addressesSlice';
import { counterPlugin } from '@/test-fixtures/counterPlugin';
import type {
  WebhooksState,
  WebhookTokensState,
} from './types';
import { plugin as webhooksPlugin } from './index';

async function setup(options: {
  dataDir?: string;
  addresses?: Record<string, { url: string }>;
} = {}): Promise<TestHarness> {
  const harness = await createTestHarness({
    prefix: 'catode-webhook-tokens-',
    plugins: [
      counterPlugin,
      webhooksPlugin,
    ],
    ...(options.dataDir === undefined ? {} : { dataDir: options.dataDir }),
  });
  registerAddresses(
    harness,
    options.addresses,
  );
  await counterPlugin.onRegister?.(harness.pluginContextFor('counter'));
  await webhooksPlugin.onRegister?.(harness.pluginContextFor('webhooks'));
  return harness;
}

async function start(harness: TestHarness): Promise<void> {
  await harness.store.rehydrate();
  await webhooksPlugin.onStart?.(harness.pluginContextFor('webhooks'));
}

function tokens(harness: TestHarness): WebhookTokensState {
  return harness.store.slice<WebhookTokensState>('webhook-tokens').get();
}

async function create(
  harness: TestHarness,
  name: string,
): Promise<void> {
  await harness.commands.execute(
    'webhooks:create',
    {
      name,
      command: { 'counter:increment': { by: 1 } },
    },
  );
}

describe(
  'the token of a webhook',
  () => {
    let harness: TestHarness | undefined;

    afterEach(async () => {
      await harness?.cleanup();
      harness = undefined;
    });

    it(
      'is made when the webhook is created, and is no part of the webhook',
      async () => {
        harness = await setup();
        await create(
          harness,
          'doorbell',
        );
        expect(tokens(harness).doorbell).toMatch(/^[\w-]{32}$/);
        expect(harness.store.slice<WebhooksState>('webhooks').get().doorbell).toEqual({
          name: 'doorbell',
          enabled: true,
          command: { 'counter:increment': { by: 1 } },
        });
      },
    );

    it(
      'differs from webhook to webhook and stays when a webhook is changed',
      async () => {
        harness = await setup();
        await create(
          harness,
          'doorbell',
        );
        await create(
          harness,
          'gate',
        );
        const before = tokens(harness);
        expect(before.doorbell).not.toBe(before.gate);
        await harness.commands.execute(
          'webhooks:update',
          {
            name: 'doorbell',
            patch: { enabled: false },
          },
        );
        expect(tokens(harness)).toEqual(before);
      },
    );

    it(
      'goes with its webhook, and a new webhook of that name gets another',
      async () => {
        harness = await setup();
        await create(
          harness,
          'doorbell',
        );
        const first = tokens(harness).doorbell;
        await harness.commands.execute(
          'webhooks:delete',
          { name: 'doorbell' },
        );
        expect(tokens(harness)).toEqual({});
        await create(
          harness,
          'doorbell',
        );
        expect(tokens(harness).doorbell).not.toBe(first);
      },
    );

    it(
      'is the same after a restart',
      async () => {
        const first = await setup();
        await create(
          first,
          'doorbell',
        );
        const token = tokens(first).doorbell;
        await first.store.flush();

        harness = await setup({ dataDir: first.dataDir });
        await start(harness);
        expect(tokens(harness)).toEqual({ doorbell: token });
      },
    );

    it(
      'is made at the start for a webhook that was stored without one',
      async () => {
        const first = await setup();
        await create(
          first,
          'doorbell',
        );
        await first.store.flush();
        await rm(join(
          first.dataDir,
          'state',
          'webhook-tokens.json',
        ));

        harness = await setup({ dataDir: first.dataDir });
        await harness.store.rehydrate();
        expect(tokens(harness)).toEqual({});
        await webhooksPlugin.onStart?.(harness.pluginContextFor('webhooks'));
        expect(tokens(harness).doorbell).toMatch(/^[\w-]{32}$/);
      },
    );

    describe(
      'webhooks:replace-token',
      () => {
        it(
          'gives the webhook another token and answers with its new address',
          async () => {
            harness = await setup();
            await create(
              harness,
              'doorbell',
            );
            const before = tokens(harness).doorbell;
            const address = await harness.commands.execute(
              'webhooks:replace-token',
              { name: 'doorbell' },
            );
            const after = tokens(harness).doorbell;
            expect(after).not.toBe(before);
            expect(address).toBe(`${API}/webhooks/doorbell/trigger/${after}`);
          },
        );

        it(
          'refuses a webhook that does not exist',
          async () => {
            harness = await setup();
            await expect(harness.commands.execute(
              'webhooks:replace-token',
              { name: 'ghost' },
            )).rejects.toMatchObject({ name: 'WebhookNotFoundError' });
            expect(tokens(harness)).toEqual({});
          },
        );
      },
    );

    describe(
      'the query webhooks:address',
      () => {
        it(
          'answers with the URL, which holds the token',
          async () => {
            harness = await setup();
            await create(
              harness,
              'doorbell',
            );
            expect(harness.queries.read(
              'webhooks:address',
              { name: 'doorbell' },
            )).toBe(`${API}/webhooks/doorbell/trigger/${tokens(harness).doorbell}`);
          },
        );

        it(
          'answers with nothing while the REST API states no address',
          async () => {
            harness = await setup({ addresses: {} });
            await create(
              harness,
              'doorbell',
            );
            expect(harness.queries.read(
              'webhooks:address',
              { name: 'doorbell' },
            )).toBeUndefined();
          },
        );

        it(
          'answers with nothing for a webhook that does not exist',
          async () => {
            harness = await setup();
            expect(harness.queries.read(
              'webhooks:address',
              { name: 'ghost' },
            )).toBeUndefined();
          },
        );

        it(
          'is for an operator',
          async () => {
            harness = await setup();
            expect(harness.queries.getReadRole('webhooks:address')).toBe('operator');
          },
        );
      },
    );
  },
);
