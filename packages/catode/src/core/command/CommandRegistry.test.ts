import {
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from 'vitest';
import { z } from 'zod';
import type {
  CommandArgs,
  CommandResult,
} from '@catode/catode/wire';
import {
  createCommand,
  CommandRegistry,
} from './CommandRegistry';
import type { Command } from './types';

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'test:entry-without-args-key': { name: string };
    'test:show': {
      args: {
        id: string;
        note?: string;
      };
      result: { id: string };
    };
  }
}

const showSchema = z.object({
  id: z.string(),
  note: z.string().optional(),
});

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
      'checks at compile time, and not at run time, what a handler returns for a command in CommandMap',
      async () => {
        const registry = new CommandRegistry();
        registry.register({
          name: 'outputs:refresh',
          schema: z.object({ output: z.string() }),
          // @ts-expect-error -- the entry declares no result
          handler: () => ({ refreshed: true }),
        });
        registry.register({
          name: 'test:show',
          schema: showSchema,
          // @ts-expect-error -- the entry declares `{ id: string }`
          handler: () => ({ id: 5 }),
        });
        await expect(registry.execute({ 'outputs:refresh': { output: 'main' } })).resolves.toEqual({ refreshed: true });
        await expect(registry.execute({ 'test:show': { id: 'drill' } })).resolves.toEqual({ id: 5 });
      },
    );

    it(
      'checks at compile time that the schema of a command in CommandMap takes what the entry declares',
      () => {
        const handler = () => ({ id: 'drill' });
        new CommandRegistry().register({
          name: 'test:show',
          // @ts-expect-error -- the entry declares `id`, this schema takes `di`
          schema: z.object({
            di: z.string(),
            note: z.string().optional(),
          }),
          handler,
        });
        new CommandRegistry().register({
          name: 'test:show',
          // @ts-expect-error -- this schema requires `desk`, which the entry does not declare
          schema: showSchema.extend({ desk: z.string() }),
          handler,
        });
        new CommandRegistry().register({
          name: 'test:show',
          // @ts-expect-error -- the entry declares `note`, which this schema does not take
          schema: z.object({ id: z.string() }),
          handler,
        });
        new CommandRegistry().register({
          name: 'test:show',
          schema: showSchema.extend({ desk: z.string().default('front') }),
          handler,
        });
        new CommandRegistry().register({
          name: 'test:show',
          schema: z.union([
            showSchema,
            z.object({
              id: z.string(),
              desk: z.string(),
            }),
          ]),
          handler,
        });
        const untyped: z.ZodType = showSchema;
        new CommandRegistry().register({
          name: 'test:show',
          schema: untyped,
          handler,
        });
      },
    );

    it(
      'lets a handler return anything for a name that is not in CommandMap or only known at run time',
      async () => {
        const registry = new CommandRegistry();
        registry.register({
          name: 'greet',
          schema: z.object({}),
          handler: () => 5,
        });
        const name: string = 'outputs:'.concat('refresh');
        registry.register({
          name,
          schema: z.object({}),
          handler: async () => ({ refreshed: true }),
        });
        await expect(registry.execute({ greet: {} })).resolves.toBe(5);
        await expect(registry.execute({ [name]: {} })).resolves.toEqual({ refreshed: true });
      },
    );

    it(
      'types the result from the CommandMap entry',
      async () => {
        const registry = new CommandRegistry();
        registry.register({
          name: 'test:show',
          schema: showSchema,
          handler: ({ id }) => ({ id }),
        });
        registry.register({
          name: 'outputs:refresh',
          schema: z.object({ output: z.string() }),
          handler: () => undefined,
        });
        const shown = await registry.execute(
          'test:show',
          { id: 'drill' },
        );
        expectTypeOf(shown).toEqualTypeOf<{ id: string }>();
        expect(shown.id).toBe('drill');
        // @ts-expect-error -- the declared result has no such field
        expect(shown.title).toBeUndefined();

        const refreshed = await registry.execute({ 'outputs:refresh': { output: 'main' } });
        expectTypeOf(refreshed).toEqualTypeOf<void>();
        expect(refreshed).toBeUndefined();
        expectTypeOf<CommandResult<'notifications:show' | 'outputs:refresh'>>().toEqualTypeOf<{ id: string } | void>();
        expectTypeOf<CommandArgs<'outputs:refresh' | 'outputs:cancel-flash'>>().toEqualTypeOf<{ output: string }>();

        const name: string = 'test:'.concat('show');
        const dynamic = await registry.execute(
          name,
          { id: 'drill' },
        );
        expectTypeOf(dynamic).toEqualTypeOf<unknown>();
        expect(dynamic).toEqual({ id: 'drill' });
      },
    );

    it(
      'runs a command by its name and args',
      async () => {
        const registry = new CommandRegistry();
        const show = vi.fn(({ id }: { id: string }) => ({ id }));
        const unlock = vi.fn();
        registry.register({
          name: 'test:show',
          schema: showSchema,
          handler: show,
        });
        registry.register({
          name: 'unlock',
          schema: z.object({}),
          handler: unlock,
        });

        await registry.execute(
          'test:show',
          {
            id: 'drill',
            note: 'weekly',
          },
        );
        expect(show).toHaveBeenCalledWith({
          id: 'drill',
          note: 'weekly',
        });

        await registry.execute('unlock');
        expect(unlock).toHaveBeenCalledWith({});
      },
    );

    it(
      'does not compile for a name that is no command, args that do not fit, or options after the args',
      () => {
        const registry = new CommandRegistry();
        const neverCalled = async (): Promise<void> => {
          await registry.execute(
            // @ts-expect-error -- no command has this name
            'test:shwo',
            { id: 'drill' },
          );
          await registry.execute(
            'test:show',
            // @ts-expect-error -- `id` is a string
            { id: 5 },
          );
          await registry.execute(
            'test:show',
            {
              id: 'drill',
              // @ts-expect-error -- the command has no such argument
              nte: 'weekly',
            },
          );
          // @ts-expect-error -- `id` is required
          await registry.execute('test:show');
          await registry.execute(
            'test:show',
            { id: 'drill' },
            // @ts-expect-error -- options go with a command that is a value
            { maxRole: 'viewer' },
          );
        };
        expect(neverCalled).toBeTypeOf('function');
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
      'execute refuses an argument the command does not declare, and does not run the handler',
      async () => {
        const registry = new CommandRegistry();
        const handler = vi.fn();
        registry.register({
          name: 'restart',
          schema: z.object({ service: z.string().optional() }),
          handler,
        });
        const error: unknown = await registry.execute({ restart: { servic: 'webui' } }).catch((caught: unknown) => caught);
        expect(error).toMatchObject({
          name: 'InvalidCommandArgsError',
          message: '[command] Invalid args for command \'restart\': Unknown key: \'servic\'',
          cause: {
            issues: [
              {
                code: 'unrecognized_keys',
                path: [],
              },
            ],
          },
        });
        expect(handler).not.toHaveBeenCalled();
      },
    );

    it(
      'execute refuses an undeclared argument before any guard is asked',
      async () => {
        const registry = new CommandRegistry();
        const guard = vi.fn();
        registry.register({
          name: 'managed-channels:delete',
          schema: z.object({
            name: z.string(),
            force: z.boolean().optional(),
          }),
          handler: () => undefined,
        });
        registry.guard(
          'managed-channels:delete',
          guard,
        );
        const misspelled: Command = {
          'managed-channels:delete': {
            name: 'news',
            forse: true,
          },
        };
        await expect(registry.execute(misspelled)).rejects.toThrow(/Unknown key: 'forse'/);
        expect(guard).not.toHaveBeenCalled();
      },
    );

    it(
      'execute throws when value is not a plain object',
      async () => {
        const registry = new CommandRegistry();
        registry.register({
          name: 'lock',
          schema: z.object({
            duration: z.string().optional(),
            until: z.string().optional(),
          }),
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
          'refuses an argument the command does not declare, under the command\'s name',
          () => {
            expect(issuesFor(
              registryWithGreet(),
              {
                greet: {
                  who: 'you',
                  loudly: true,
                },
              },
            )).toEqual([
              {
                path: ['greet'],
                message: 'Unknown key: \'loudly\'',
              },
            ]);
          },
        );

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
  'createCommand',
  () => {
    it(
      'builds the envelope for a declared command',
      () => {
        expect(createCommand(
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
      'leaves the args out when every one of them may be left out',
      () => {
        expect(createCommand('unlock')).toEqual({ unlock: {} });
        // @ts-expect-error -- `output` and `channel` are required
        createCommand('outputs:display');
      },
    );

    it(
      'takes a name that is only known at run time',
      () => {
        const name: string = 'outputs:'.concat('display');
        expect(createCommand(
          name,
          { output: 'main' },
        )).toEqual({ 'outputs:display': { output: 'main' } });
      },
    );

    it(
      'does not compile with a mistyped name or with args of the wrong type',
      () => {
        createCommand(
          // @ts-expect-error -- no command has this name
          'outputs:dsplay',
          {
            output: 'main',
            channel: 'menu',
          },
        );
        // @ts-expect-error -- `output` is a string
        createCommand(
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
        createCommand(
          'test:entry-without-args-key',
          { name: 'news' },
        );
      },
    );
  },
);
