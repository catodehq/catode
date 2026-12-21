import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { z } from 'zod';
import { CommandRegistry } from './CommandRegistry';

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
  },
);
