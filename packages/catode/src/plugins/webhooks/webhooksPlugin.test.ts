import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { z } from 'zod';
import { cmd } from '@/core/command';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { isAppError } from '@/lib/errors';
import { counterPlugin } from '@/test-fixtures/counterPlugin';
import type { CounterState } from '@/test-fixtures/counterPlugin';
import type {
  WebhookRunsState,
  WebhooksState,
} from './types';
import { plugin as webhooksPlugin } from './index';

async function setup(): Promise<TestHarness> {
  const harness = await createTestHarness({
    prefix: 'catode-webhooks-',
    plugins: [
      counterPlugin,
      webhooksPlugin,
    ],
  });
  await counterPlugin.onRegister?.(harness.pluginContextFor('counter'));
  await webhooksPlugin.onRegister?.(harness.pluginContextFor('webhooks'));
  return harness;
}

function webhooks(harness: TestHarness): WebhooksState {
  return harness.store.slice<WebhooksState>('webhooks').get();
}

function runs(harness: TestHarness): WebhookRunsState {
  return harness.store.slice<WebhookRunsState>('webhook-runs').get();
}

describe(
  'WebhooksPlugin CRUD',
  () => {
    let harness: TestHarness | undefined;

    beforeEach(async () => {
      harness = await setup();
    });

    afterEach(async () => {
      if (harness) {
        await harness.cleanup();
        harness = undefined;
      }
    });

    it(
      'creates a webhook with enabled defaulted to true',
      async () => {
        await harness!.commands.execute(cmd(
          'webhooks:create',
          {
            name: 'deploy',
            command: { 'counter:increment': { by: 1 } },
          },
        ));
        const stored = webhooks(harness!).deploy;
        expect(stored?.enabled).toBe(true);
        expect(stored?.command).toEqual({ 'counter:increment': { by: 1 } });
      },
    );

    it(
      'rejects a duplicate name',
      async () => {
        const create = cmd(
          'webhooks:create',
          {
            name: 'dup',
            command: { 'counter:increment': {} },
          },
        );
        await harness!.commands.execute(create);
        await expect(harness!.commands.execute(create)).rejects.toMatchObject({ name: 'WebhookAlreadyExistsError' });
      },
    );

    it(
      'updates a webhook by patch, leaving the name immutable',
      async () => {
        await harness!.commands.execute(cmd(
          'webhooks:create',
          {
            name: 'wh',
            command: { 'counter:increment': { by: 1 } },
            description: 'before',
          },
        ));
        await harness!.commands.execute(cmd(
          'webhooks:update',
          {
            name: 'wh',
            patch: {
              command: { 'counter:increment': { by: 9 } },
              description: 'after',
            },
          },
        ));
        const stored = webhooks(harness!).wh;
        expect(stored?.command).toEqual({ 'counter:increment': { by: 9 } });
        expect(stored?.description).toBe('after');
      },
    );

    it(
      'errors when updating or deleting an unknown webhook',
      async () => {
        await expect(harness!.commands.execute(cmd(
          'webhooks:update',
          {
            name: 'ghost',
            patch: {},
          },
        ))).rejects.toMatchObject({ name: 'WebhookNotFoundError' });
        await expect(harness!.commands.execute(cmd(
          'webhooks:delete',
          { name: 'ghost' },
        ))).rejects.toMatchObject({ name: 'WebhookNotFoundError' });
      },
    );

    it(
      'enable/disable are idempotent sugar over update',
      async () => {
        await harness!.commands.execute(cmd(
          'webhooks:create',
          {
            name: 'wh',
            command: { 'counter:increment': {} },
            enabled: false,
          },
        ));
        expect(webhooks(harness!).wh?.enabled).toBe(false);

        await harness!.commands.execute(cmd(
          'webhooks:enable',
          { name: 'wh' },
        ));
        expect(webhooks(harness!).wh?.enabled).toBe(true);
        await harness!.commands.execute(cmd(
          'webhooks:enable',
          { name: 'wh' },
        ));
        expect(webhooks(harness!).wh?.enabled).toBe(true);

        await harness!.commands.execute(cmd(
          'webhooks:disable',
          { name: 'wh' },
        ));
        expect(webhooks(harness!).wh?.enabled).toBe(false);
      },
    );
  },
);

describe(
  'WebhooksPlugin fire + last-run',
  () => {
    let harness: TestHarness | undefined;

    beforeEach(async () => {
      harness = await setup();
    });

    afterEach(async () => {
      if (harness) {
        await harness.cleanup();
        harness = undefined;
      }
    });

    it(
      'fires the stored command and records a success run',
      async () => {
        await harness!.commands.execute(cmd(
          'webhooks:create',
          {
            name: 'bump',
            command: { 'counter:increment': { by: 3 } },
          },
        ));
        await harness!.commands.execute(cmd(
          'webhooks:fire',
          { name: 'bump' },
        ));
        expect(harness!.store.slice<CounterState>('counter').get().count).toBe(3);
        const run = runs(harness!).bump;
        expect(run?.status).toBe('success');
        expect(run?.finishedAt).toBeGreaterThanOrEqual(run!.startedAt);
      },
    );

    it(
      'fires a disabled webhook too (gating is the trigger route\'s job)',
      async () => {
        await harness!.commands.execute(cmd(
          'webhooks:create',
          {
            name: 'bump',
            command: { 'counter:increment': { by: 1 } },
            enabled: false,
          },
        ));
        await harness!.commands.execute(cmd(
          'webhooks:fire',
          { name: 'bump' },
        ));
        expect(harness!.store.slice<CounterState>('counter').get().count).toBe(1);
      },
    );

    it(
      'records an error run when the command throws, without rethrowing',
      async () => {
        await harness!.commands.execute(cmd(
          'webhooks:create',
          {
            name: 'broken',
            command: { 'nonexistent:command': {} },
          },
        ));
        await expect(harness!.commands.execute(cmd(
          'webhooks:fire',
          { name: 'broken' },
        ))).resolves.toBeUndefined();
        const run = runs(harness!).broken;
        expect(run?.status).toBe('error');
        expect(run?.error?.message).toBeTruthy();
      },
    );

    it(
      'firing a missing webhook is a silent no-op',
      async () => {
        await expect(harness!.commands.execute(cmd(
          'webhooks:fire',
          { name: 'ghost' },
        ))).resolves.toBeUndefined();
        expect(runs(harness!).ghost).toBeUndefined();
      },
    );

    it(
      'deleting a webhook drops its last-run entry',
      async () => {
        await harness!.commands.execute(cmd(
          'webhooks:create',
          {
            name: 'wh',
            command: { 'counter:increment': {} },
          },
        ));
        await harness!.commands.execute(cmd(
          'webhooks:fire',
          { name: 'wh' },
        ));
        expect(runs(harness!).wh).toBeDefined();
        await harness!.commands.execute(cmd(
          'webhooks:delete',
          { name: 'wh' },
        ));
        expect(runs(harness!).wh).toBeUndefined();
      },
    );

    it(
      'surfaces AppErrors with structured metadata',
      async () => {
        try {
          await harness!.commands.execute(cmd(
            'webhooks:delete',
            { name: 'ghost' },
          ));
          expect.unreachable('delete of a missing webhook should throw');
        } catch (error) {
          expect(isAppError(error)).toBe(true);
          if (isAppError(error)) {
            expect(error.component).toBe('plugin:webhooks');
            expect(error.metadata).toMatchObject({ name: 'ghost' });
          }
        }
      },
    );
  },
);

describe(
  'webhooks confused-deputy ceiling',
  () => {
    it(
      'rejects creating a webhook whose command requires a higher role than webhooks allow',
      async () => {
        const harness = await setup();
        harness.commands.register({
          name: 'test:admin',
          description: 'admin-only test command',
          requiredRole: 'admin',
          schema: z.record(
            z.string(),
            z.unknown(),
          ),
          handler: () => undefined,
        });
        try {
          await expect(harness.commands.execute(cmd(
            'webhooks:create',
            {
              name: 'escalate',
              command: { 'test:admin': {} },
            },
          ))).rejects.toThrow(/ceiling|admin-only/);
          expect(webhooks(harness).escalate).toBeUndefined();
        } finally {
          await harness.cleanup();
        }
      },
    );
  },
);
