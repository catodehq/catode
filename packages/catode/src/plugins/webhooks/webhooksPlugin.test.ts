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
      'refuses a command that does not exist, naming it under `command`',
      async () => {
        await expect(harness!.commands.execute(cmd(
          'webhooks:create',
          {
            name: 'typo',
            command: { 'counter:incremnt': {} },
          },
        ))).rejects.toMatchObject({
          name: 'WebhookCommandInvalidError',
          message: expect.stringContaining('command.counter:incremnt: Unknown command') as unknown,
          cause: {
            issues: [
              {
                path: [
                  'command',
                  'counter:incremnt',
                ],
              },
            ],
          },
        });
        expect(webhooks(harness!).typo).toBeUndefined();
      },
    );

    it(
      'refuses args the stored command would reject, on create and on update',
      async () => {
        const badArgs = { 'counter:increment': { by: 'lots' } };
        const invalid = {
          name: 'WebhookCommandInvalidError',
          cause: {
            issues: [
              {
                path: [
                  'command',
                  'counter:increment',
                  'by',
                ],
              },
            ],
          },
        };
        await expect(harness!.commands.execute(cmd(
          'webhooks:create',
          {
            name: 'bad',
            command: badArgs,
          },
        ))).rejects.toMatchObject(invalid);

        await harness!.commands.execute(cmd(
          'webhooks:create',
          {
            name: 'good',
            command: { 'counter:increment': { by: 1 } },
          },
        ));
        await expect(harness!.commands.execute(cmd(
          'webhooks:update',
          {
            name: 'good',
            patch: { command: badArgs },
          },
        ))).rejects.toMatchObject(invalid);
        expect(webhooks(harness!).good?.command).toEqual({ 'counter:increment': { by: 1 } });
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
      'leaves a disabled webhook disabled when the patch does not name enabled',
      async () => {
        await harness!.commands.execute(cmd(
          'webhooks:create',
          {
            name: 'wh',
            command: { 'counter:increment': { by: 1 } },
            enabled: false,
          },
        ));
        await harness!.commands.execute(cmd(
          'webhooks:update',
          {
            name: 'wh',
            patch: { description: 'door bell' },
          },
        ));
        expect(webhooks(harness!).wh).toMatchObject({
          enabled: false,
          description: 'door bell',
        });
      },
    );

    it(
      'removes a field the patch sets to null',
      async () => {
        await harness!.commands.execute(cmd(
          'webhooks:create',
          {
            name: 'wh',
            command: { 'counter:increment': { by: 1 } },
            description: 'door bell',
          },
        ));
        await harness!.commands.execute(cmd(
          'webhooks:update',
          {
            name: 'wh',
            patch: { description: null },
          },
        ));
        expect(webhooks(harness!).wh).toEqual({
          name: 'wh',
          command: { 'counter:increment': { by: 1 } },
          enabled: true,
        });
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
      'webhooks:trigger runs the command of an enabled webhook',
      async () => {
        await harness!.commands.execute(cmd(
          'webhooks:create',
          {
            name: 'bump',
            command: { 'counter:increment': { by: 2 } },
          },
        ));
        await harness!.commands.execute(cmd(
          'webhooks:trigger',
          { name: 'bump' },
        ));
        expect(harness!.store.slice<CounterState>('counter').get().count).toBe(2);
        expect(runs(harness!).bump?.status).toBe('success');
      },
    );

    it(
      'webhooks:trigger refuses a disabled webhook and runs nothing',
      async () => {
        await harness!.commands.execute(cmd(
          'webhooks:create',
          {
            name: 'bump',
            command: { 'counter:increment': { by: 2 } },
            enabled: false,
          },
        ));
        await expect(harness!.commands.execute(cmd(
          'webhooks:trigger',
          { name: 'bump' },
        ))).rejects.toMatchObject({
          name: 'WebhookForbiddenError',
          component: 'plugin:webhooks',
        });
        expect(harness!.store.slice<CounterState>('counter').get().count).toBe(0);
        expect(runs(harness!).bump).toBeUndefined();
      },
    );

    it(
      'webhooks:trigger refuses a webhook that does not exist',
      async () => {
        await expect(harness!.commands.execute(cmd(
          'webhooks:trigger',
          { name: 'ghost' },
        ))).rejects.toMatchObject({ name: 'WebhookNotFoundError' });
      },
    );

    it(
      'fires a disabled webhook too (refusing one is webhooks:trigger\'s job)',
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
        harness!.commands.register({
          name: 'test:boom',
          schema: z.object({}),
          handler: () => {
            throw new Error('boom');
          },
        });
        await harness!.commands.execute(cmd(
          'webhooks:create',
          {
            name: 'broken',
            command: { 'test:boom': {} },
          },
        ));
        await expect(harness!.commands.execute(cmd(
          'webhooks:fire',
          { name: 'broken' },
        ))).resolves.toBeUndefined();
        const run = runs(harness!).broken;
        expect(run?.status).toBe('error');
        expect(run?.error?.message).toBe('boom');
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
