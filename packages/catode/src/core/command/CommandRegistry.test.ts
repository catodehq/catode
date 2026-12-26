import {
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from 'vitest';
import { z } from 'zod';
import {
  cmd,
  CommandRegistry,
} from './CommandRegistry';

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'test:entry-without-args-key': { name: string };
  }
}

describe(
  'CommandRegistry',
  () => {
    it(
      'registers a command and exposes it via getDefinitions',
      () => {
        const registry = new CommandRegistry();
        const handler = vi.fn();
        registry.register({
          name: 'greet',
          schema: z.object({ who: z.string() }),
          handler,
        });
        expect(registry.getDefinitions()).toHaveLength(1);
        expect(registry.getDefinitions()[0]?.name).toBe('greet');
      },
    );

    it(
      'throws on duplicate registration',
      () => {
        const registry = new CommandRegistry();
        registry.register({
          name: 'greet',
          schema: z.object({}),
          handler: () => undefined,
        });
        expect(() =>
          registry.register({
            name: 'greet',
            schema: z.object({}),
            handler: () => undefined,
          })).toThrow(/already registered/);
      },
    );

    it(
      'execute validates args and passes parsed data to handler',
      async () => {
        const registry = new CommandRegistry();
        const handler = vi.fn();
        registry.register({
          name: 'greet',
          schema: z.object({ who: z.string() }),
          handler,
        });
        await registry.execute({ greet: { who: 'world' } });
        expect(handler).toHaveBeenCalledOnce();
        expect(handler.mock.calls[0]?.[0]).toEqual({ who: 'world' });
      },
    );

    it(
      'execute supports an empty args object for commands without args',
      async () => {
        const registry = new CommandRegistry();
        const handler = vi.fn();
        registry.register({
          name: 'refresh',
          schema: z.object({}),
          handler,
        });
        await registry.execute({ refresh: {} });
        expect(handler).toHaveBeenCalledOnce();
      },
    );

    it(
      'execute awaits async handlers',
      async () => {
        const registry = new CommandRegistry();
        let resolved = false;
        registry.register({
          name: 'slow',
          schema: z.object({}),
          handler: async () => {
            await new Promise((resolve) => setTimeout(
              resolve,
              5,
            ));
            resolved = true;
          },
        });
        await registry.execute({ slow: {} });
        expect(resolved).toBe(true);
      },
    );

    it(
      'execute resolves with what the handler returns',
      async () => {
        const registry = new CommandRegistry();
        registry.register({
          name: 'greet',
          schema: z.object({ who: z.string() }),
          handler: ({ who }) => ({ greeting: `hello ${who}` }),
        });
        registry.register({
          name: 'greet-later',
          schema: z.object({ who: z.string() }),
          handler: async ({ who }) => {
            await Promise.resolve();
            return { greeting: `hello ${who}` };
          },
        });
        await expect(registry.execute({ greet: { who: 'world' } })).resolves.toEqual({ greeting: 'hello world' });
        await expect(registry.execute({ 'greet-later': { who: 'world' } })).resolves.toEqual({ greeting: 'hello world' });
      },
    );

    it(
      'execute resolves with undefined when the handler returns nothing',
      async () => {
        const registry = new CommandRegistry();
        registry.register({
          name: 'refresh',
          schema: z.object({}),
          handler: () => undefined,
        });
        registry.register({
          name: 'refresh-later',
          schema: z.object({}),
          handler: async () => {
            await Promise.resolve();
          },
        });
        await expect(registry.execute({ refresh: {} })).resolves.toBeUndefined();
        await expect(registry.execute({ 'refresh-later': {} })).resolves.toBeUndefined();
      },
    );

    it(
      'does not check the returned value',
      async () => {
        const registry = new CommandRegistry();
        registry.register({
          name: 'notifications:show',
          schema: z.object({}),
          handler: () => 'not the declared shape',
        });
        await expect(registry.execute({ 'notifications:show': {} })).resolves.toBe('not the declared shape');
      },
    );

    it(
      'types the result from the CommandMap entry',
      async () => {
        const registry = new CommandRegistry();
        registry.register({
          name: 'notifications:show',
          schema: z.object({ id: z.string() }),
          handler: ({ id }) => ({ id }),
        });
        registry.register({
          name: 'outputs:refresh',
          schema: z.object({ output: z.string() }),
          handler: () => undefined,
        });
        const shown = await registry.execute(cmd(
          'notifications:show',
          { id: 'drill' },
        ));
        expectTypeOf(shown).toEqualTypeOf<{ id: string }>();
        expect(shown.id).toBe('drill');
        // @ts-expect-error -- the declared result has no such field
        expect(shown.title).toBeUndefined();

        const refreshed = await registry.execute({ 'outputs:refresh': { output: 'main' } });
        expectTypeOf(refreshed).toEqualTypeOf<void>();
        expect(refreshed).toBeUndefined();

        const name: string = 'notifications:'.concat('show');
        const dynamic = await registry.execute(cmd(
          name,
          { id: 'drill' },
        ));
        expectTypeOf(dynamic).toEqualTypeOf<unknown>();
        expect(dynamic).toEqual({ id: 'drill' });
      },
    );

    it(
      'execute throws on unknown command',
      async () => {
        const registry = new CommandRegistry();
        await expect(registry.execute({ missing: {} })).rejects.toThrow(/Unknown command/);
      },
    );

    it(
      'execute throws on Zod validation failure',
      async () => {
        const registry = new CommandRegistry();
        registry.register({
          name: 'greet',
          schema: z.object({ who: z.string() }),
          handler: () => undefined,
        });
        await expect(registry.execute({ greet: { who: 42 } })).rejects.toThrow(/Invalid args/);
      },
    );

    it(
      'execute throws when value is not a plain object',
      async () => {
        const registry = new CommandRegistry();
        registry.register({
          name: 'lock',
          schema: z.object({}),
          handler: () => undefined,
        });
        await expect(registry.execute({ lock: '5m' } as unknown as Record<string, unknown>)).rejects.toThrow(/must be a plain object/);
      },
    );

    it(
      'execute throws on object with multiple top-level keys',
      async () => {
        const registry = new CommandRegistry();
        await expect(registry.execute({
          a: {},
          b: {},
        })).rejects.toThrow(/exactly one top-level key/);
      },
    );

    it(
      'execute throws on object with zero top-level keys',
      async () => {
        const registry = new CommandRegistry();
        await expect(registry.execute({})).rejects.toThrow(/exactly one top-level key/);
      },
    );

    it(
      'handler errors propagate from execute',
      async () => {
        const registry = new CommandRegistry();
        registry.register({
          name: 'boom',
          schema: z.object({}),
          handler: () => {
            throw new Error('explosion');
          },
        });
        await expect(registry.execute({ boom: {} })).rejects.toThrow(/explosion/);
      },
    );

    it(
      'maxRole caps indirect execution: an admin command above the ceiling is refused',
      async () => {
        const registry = new CommandRegistry();
        const adminHandler = vi.fn();
        registry.register({
          name: 'danger',
          requiredRole: 'admin',
          schema: z.object({}),
          handler: adminHandler,
        });
        await expect(registry.execute(
          { danger: {} },
          { maxRole: 'operator' },
        )).rejects.toThrow(/CommandRoleExceededError|ceiling|admin-only/);
        expect(adminHandler).not.toHaveBeenCalled();
        await registry.execute({ danger: {} });
        expect(adminHandler).toHaveBeenCalledOnce();
      },
    );

    it(
      'maxRole allows a command at or below the ceiling',
      async () => {
        const registry = new CommandRegistry();
        const handler = vi.fn();
        registry.register({
          name: 'op',
          schema: z.object({}),
          handler,
        });
        await registry.execute(
          { op: {} },
          { maxRole: 'operator' },
        );
        expect(handler).toHaveBeenCalledOnce();
      },
    );

    it(
      'maxRole lets the result of an allowed command through and gives none for a refused one',
      async () => {
        const registry = new CommandRegistry();
        registry.register({
          name: 'op',
          schema: z.object({}),
          handler: () => ({ done: true }),
        });
        registry.register({
          name: 'danger',
          requiredRole: 'admin',
          schema: z.object({}),
          handler: () => ({ done: true }),
        });
        await expect(registry.execute(
          { op: {} },
          { maxRole: 'operator' },
        )).resolves.toEqual({ done: true });
        await expect(registry.execute(
          { danger: {} },
          { maxRole: 'operator' },
        )).rejects.toMatchObject({ name: 'CommandRoleExceededError' });
      },
    );

    describe(
      'envelopeSchema',
      () => {
        const registryWithGreet = (): CommandRegistry => {
          const registry = new CommandRegistry();
          registry.register({
            name: 'greet',
            schema: z.object({ who: z.string() }),
            handler: () => undefined,
          });
          return registry;
        };

        const issuesFor = (
          registry: CommandRegistry,
          command: unknown,
        ): { path: PropertyKey[];
          message: string; }[] => {
          const result = registry.envelopeSchema().safeParse(command);
          return result.success
            ? []
            : result.error.issues.map((issue) => ({
                path: issue.path,
                message: issue.message,
              }));
        };

        it(
          'accepts a command execute would run, without running it',
          () => {
            const registry = new CommandRegistry();
            const handler = vi.fn();
            registry.register({
              name: 'greet',
              schema: z.object({ who: z.string() }),
              handler,
            });
            expect(issuesFor(
              registry,
              { greet: { who: 'world' } },
            )).toEqual([]);
            expect(handler).not.toHaveBeenCalled();
          },
        );

        it(
          'names an unknown command at its key',
          () => {
            expect(issuesFor(
              registryWithGreet(),
              { wave: {} },
            )).toEqual([
              {
                path: ['wave'],
                message: 'Unknown command',
              },
            ]);
          },
        );

        it(
          'reports args that do not fit, with the path inside the command',
          () => {
            const issues = issuesFor(
              registryWithGreet(),
              { greet: { who: 7 } },
            );
            expect(issues).toHaveLength(1);
            expect(issues[0]?.path).toEqual([
              'greet',
              'who',
            ]);
          },
        );

        it(
          'rejects an envelope without exactly one key, and args that are not an object',
          () => {
            const registry = registryWithGreet();
            expect(issuesFor(
              registry,
              {},
            )[0]?.message).toMatch(/exactly one key/);
            expect(issuesFor(
              registry,
              {
                greet: { who: 'a' },
                wave: {},
              },
            )[0]?.message).toMatch(/exactly one key/);
            expect(issuesFor(
              registry,
              { greet: 'world' },
            )).toEqual([
              {
                path: ['greet'],
                message: 'Command args must be an object; got string',
              },
            ]);
          },
        );

        it(
          'sees commands registered after the schema was made',
          () => {
            const registry = new CommandRegistry();
            const schema = registry.envelopeSchema();
            expect(schema.safeParse({ late: {} }).success).toBe(false);
            registry.register({
              name: 'late',
              schema: z.object({}),
              handler: () => undefined,
            });
            expect(schema.safeParse({ late: {} }).success).toBe(true);
          },
        );
      },
    );

    describe(
      'guards',
      () => {
        const setup = () => {
          const registry = new CommandRegistry();
          const handler = vi.fn();
          registry.register({
            name: 'managed-channels:delete',
            schema: z.object({
              name: z.string(),
              force: z.boolean().optional(),
            }),
            overridesGuards: ({ force }) => force === true,
            handler,
          });
          return {
            registry,
            handler,
          };
        };

        it(
          'runs the command when no guard objects',
          async () => {
            const {
              registry,
              handler,
            } = setup();
            registry.guard(
              'managed-channels:delete',
              () => undefined,
            );
            await registry.execute({ 'managed-channels:delete': { name: 'news' } });
            expect(handler).toHaveBeenCalledOnce();
          },
        );

        it(
          'refuses with every objection and does not run the handler',
          async () => {
            const {
              registry,
              handler,
            } = setup();
            registry.guard(
              'managed-channels:delete',
              ({ name }) => `${name} is on output main`,
            );
            registry.guard(
              'managed-channels:delete',
              () => undefined,
            );
            registry.guard(
              'managed-channels:delete',
              ({ name }) => `${name} is the lock channel`,
            );
            await expect(registry.execute({ 'managed-channels:delete': { name: 'news' } })).rejects.toMatchObject({
              name: 'CommandRefusedError',
              message: '[command] Refused: news is on output main; news is the lock channel',
              metadata: {
                command: 'managed-channels:delete',
                reasons: [
                  'news is on output main',
                  'news is the lock channel',
                ],
              },
            });
            expect(handler).not.toHaveBeenCalled();
          },
        );

        it(
          'runs past the guards when the command says its args override them',
          async () => {
            const {
              registry,
              handler,
            } = setup();
            const guard = vi.fn(() => 'in use');
            registry.guard(
              'managed-channels:delete',
              guard,
            );
            await registry.execute({
              'managed-channels:delete': {
                name: 'news',
                force: true,
              },
            });
            expect(handler).toHaveBeenCalledOnce();
            expect(guard).not.toHaveBeenCalled();
          },
        );

        it(
          'resolves with the result only when no guard objects or the args override them',
          async () => {
            const registry = new CommandRegistry();
            registry.register({
              name: 'managed-channels:delete',
              schema: z.object({
                name: z.string(),
                force: z.boolean().optional(),
              }),
              overridesGuards: ({ force }) => force === true,
              handler: ({ name }) => ({ deleted: name }),
            });
            await expect(registry.execute({ 'managed-channels:delete': { name: 'news' } }))
              .resolves.toEqual({ deleted: 'news' });
            registry.guard(
              'managed-channels:delete',
              () => 'in use',
            );
            await expect(registry.execute({ 'managed-channels:delete': { name: 'news' } }))
              .rejects.toMatchObject({ name: 'CommandRefusedError' });
            await expect(registry.execute({
              'managed-channels:delete': {
                name: 'news',
                force: true,
              },
            })).resolves.toEqual({ deleted: 'news' });
          },
        );

        it(
          'checks the args before asking the guards',
          async () => {
            const { registry } = setup();
            const guard = vi.fn(() => 'in use');
            registry.guard(
              'managed-channels:delete',
              guard,
            );
            await expect(registry.execute({ 'managed-channels:delete': { name: 42 } }))
              .rejects.toMatchObject({ name: 'InvalidCommandArgsError' });
            expect(guard).not.toHaveBeenCalled();
          },
        );
      },
    );
  },
);

describe(
  'cmd',
  () => {
    it(
      'builds the envelope for a declared command',
      () => {
        expect(cmd(
          'outputs:display',
          {
            output: 'main',
            channel: 'menu',
          },
        )).toEqual({
          'outputs:display': {
            output: 'main',
            channel: 'menu',
          },
        });
      },
    );

    it(
      'takes a name that is only known at run time',
      () => {
        const name: string = 'outputs:'.concat('display');
        expect(cmd(
          name,
          { output: 'main' },
        )).toEqual({ 'outputs:display': { output: 'main' } });
      },
    );

    it(
      'does not compile with a mistyped name or with args of the wrong type',
      () => {
        cmd(
          // @ts-expect-error -- no command has this name
          'outputs:dsplay',
          {
            output: 'main',
            channel: 'menu',
          },
        );
        // @ts-expect-error -- `output` is a string
        cmd(
          'outputs:display',
          {
            output: 5,
            channel: 'menu',
          },
        );
      },
    );

    it(
      'does not compile for an entry that is the args type itself',
      () => {
        // @ts-expect-error -- the entry has no `args`, so nothing fits
        cmd(
          'test:entry-without-args-key',
          { name: 'news' },
        );
      },
    );
  },
);
