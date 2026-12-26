import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { z } from 'zod';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { createError } from '@/lib/errors';
import { sessionArgsSchema } from '@/test-fixtures/sessionPlugins';
import type { Session } from '@/test-fixtures/sessionPlugins';
import { MethodRegistry } from './MethodRegistry';

type Client = {
  request: (path: string) => string;
};

describe(
  'MethodRegistry',
  () => {
    let methods: MethodRegistry;

    const call = (
      name: string,
      args?: Record<string, unknown>,
    ): Promise<unknown> => methods.call(
      name,
      args,
    );

    const registerGreet = (): void => {
      methods.register({
        name: 'rooms:greet',
        schema: z.object({
          name: z.string(),
          greeting: z.string().default('Hello'),
        }),
        handler: ({
          name,
          greeting,
        }) => `${greeting}, ${name}`,
      });
    };

    beforeEach(() => {
      methods = new MethodRegistry();
    });

    it(
      'calls the handler with the parsed args and resolves with what it returns',
      async () => {
        registerGreet();
        await expect(call(
          'rooms:greet',
          {
            name: 'attic',
            greeting: 'Welcome',
          },
        )).resolves.toBe('Welcome, attic');
      },
    );

    it(
      'fills schema defaults, also when no args are passed',
      async () => {
        registerGreet();
        await expect(call(
          'rooms:greet',
          { name: 'attic' },
        )).resolves.toBe('Hello, attic');
        methods.register({
          name: 'rooms:floor',
          schema: z.object({ floor: z.number().int().default(0) }),
          handler: ({ floor }) => floor,
        });
        await expect(call('rooms:floor')).resolves.toBe(0);
      },
    );

    it(
      'returns a promise for a synchronous handler and awaits an asynchronous one',
      async () => {
        methods.register({
          name: 'rooms:sync',
          schema: z.object({}),
          handler: () => 'now',
        });
        methods.register({
          name: 'rooms:async',
          schema: z.object({}),
          handler: async () => {
            await new Promise((resolve) => {
              setTimeout(
                resolve,
                1,
              );
            });
            return 'later';
          },
        });
        const pending = call('rooms:sync');
        expect(pending).toBeInstanceOf(Promise);
        await expect(pending).resolves.toBe('now');
        await expect(call('rooms:async')).resolves.toBe('later');
      },
    );

    it(
      'refuses a second registration of a name',
      () => {
        registerGreet();
        let error: unknown;
        try {
          registerGreet();
        } catch (thrown) {
          error = thrown;
        }
        expect(error).toMatchObject({
          name: 'MethodAlreadyRegisteredError',
          component: 'method',
          metadata: { method: 'rooms:greet' },
        });
      },
    );

    it(
      'rejects a call to a name nobody registered',
      async () => {
        const pending = call('rooms:missing');
        expect(pending).toBeInstanceOf(Promise);
        await expect(pending).rejects.toMatchObject({
          name: 'UnknownMethodError',
          component: 'method',
          message: '[method] Unknown method: \'rooms:missing\'',
          metadata: { method: 'rooms:missing' },
        });
      },
    );

    it(
      'rejects args that do not fit the schema with one readable line and does not call the handler',
      async () => {
        let calls = 0;
        methods.register({
          name: 'rooms:book',
          schema: z.object({
            name: z.string(),
            seats: z.number().int().min(1),
          }),
          handler: () => {
            calls += 1;
          },
        });
        const error = await call(
          'rooms:book',
          {
            name: 5,
            seats: 0,
          },
        ).catch((thrown: unknown) => thrown);
        expect(error).toMatchObject({
          name: 'InvalidMethodArgsError',
          component: 'method',
          metadata: { method: 'rooms:book' },
        });
        expect((error as Error).message).toBe('[method] Invalid args for method \'rooms:book\': name: Invalid input: expected string, received number; seats: Too small: expected number to be >=1');
        expect((error as Error).cause).toBeInstanceOf(z.ZodError);
        expect(calls).toBe(0);
      },
    );

    it(
      'passes on what the handler throws or rejects with, unchanged',
      async () => {
        const thrown = new Error('socket closed');
        const rejected = createError({
          name: 'SessionExpiredError',
          component: 'plugin:acme',
          message: 'The session expired',
        });
        methods.register({
          name: 'rooms:throws',
          schema: z.object({}),
          handler: () => {
            throw thrown;
          },
        });
        methods.register({
          name: 'rooms:rejects',
          schema: z.object({}),
          handler: () => Promise.reject(rejected),
        });
        await expect(call('rooms:throws')).rejects.toBe(thrown);
        await expect(call('rooms:rejects')).rejects.toBe(rejected);
      },
    );

    it(
      'hands an object with functions to the handler and back to the caller by reference',
      async () => {
        const client: Client = { request: (path) => `GET ${path}` };
        const connection = {
          client,
          close: (): void => undefined,
        };
        let received: Client | undefined;
        methods.register({
          name: 'rooms:connect',
          schema: z.object({ client: z.custom<Client>((value) => typeof (value as Client | undefined)?.request === 'function') }),
          handler: (args) => {
            received = args.client;
            return connection;
          },
        });
        await expect(call(
          'rooms:connect',
          { client },
        )).resolves.toBe(connection);
        expect(received).toBe(client);
        await expect(call(
          'rooms:connect',
          { client: { request: 'GET' } },
        )).rejects.toMatchObject({ name: 'InvalidMethodArgsError' });
      },
    );

    describe(
      'typing',
      () => {
        beforeEach(() => {
          methods.register({
            name: 'acme:session',
            schema: sessionArgsSchema,
            handler: ({ account }): Session => ({
              account,
              send: (text) => `${account} sent ${text}`,
            }),
          });
        });

        it(
          'types the args and the result of a method that has a MethodMap entry',
          async () => {
            const session = await methods.call('acme:session');
            expect(session.send('hello')).toBe('main sent hello');
            const other = await methods.call(
              'acme:session',
              { account: 'second' },
            );
            expect(other.account).toBe('second');
          },
        );

        it(
          'does not compile with a mistyped name or with args of the wrong type',
          async () => {
            // @ts-expect-error -- no method has this name
            await expect(methods.call('acme:sesion')).rejects.toMatchObject({ name: 'UnknownMethodError' });
            // @ts-expect-error -- `account` is a string
            const wrongArgs = methods.call(
              'acme:session',
              { account: 5 },
            );
            await expect(wrongArgs).rejects.toMatchObject({ name: 'InvalidMethodArgsError' });
          },
        );
      },
    );

    describe(
      'in the test harness',
      () => {
        let harness: TestHarness;

        beforeEach(async () => {
          harness = await createTestHarness({ prefix: 'catode-method-' });
        });

        afterEach(async () => {
          await harness.cleanup();
        });

        it(
          'is one registry for the harness and every plugin context',
          async () => {
            const provider = harness.pluginContextFor('acme');
            const consumer = harness.pluginContextFor('acme-user');
            expect(provider.methods).toBe(harness.methods);
            expect(consumer.methods).toBe(harness.methods);
            provider.methods.register({
              name: 'rooms:count',
              schema: z.object({}),
              handler: () => 3,
            });
            await expect(consumer.methods.call(
              'rooms:count' as string,
              {},
            )).resolves.toBe(3);
          },
        );
      },
    );
  },
);
