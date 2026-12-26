import {
  mkdtemp,
  readFile,
  rm,
} from 'node:fs/promises';
import {
  hostname,
  tmpdir,
} from 'node:os';
import { join } from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { z } from 'zod';
import { createLogger } from '@/core/logger';
import { createApp } from './createApp';
import type { App } from './createApp';
import { counterPlugin } from './test-fixtures/counterPlugin';
import type { CounterState } from './test-fixtures/counterPlugin';
import { createSessionPlugins } from './test-fixtures/sessionPlugins';

describe(
  'createApp',
  () => {
    let dataDir: string;
    let app: App | undefined;
    const silentLogger = createLogger({ level: 'silent' });

    beforeEach(async () => {
      dataDir = await mkdtemp(join(
        tmpdir(),
        'catode-createapp-',
      ));
    });

    afterEach(async () => {
      if (app !== undefined) {
        await app.stop('test-cleanup');
        app = undefined;
      }
      await rm(
        dataDir,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'wires a complete app from a configRaw + plugin set, runs commands, stops cleanly',
      async () => {
        app = await createApp({
          configRaw: { 'data-dir': dataDir },
          logger: silentLogger,
          plugins: [counterPlugin],
        });

        await app.start();

        const slice = app.store.slice<CounterState>('counter');
        expect(slice.get().count).toBe(0);
        await app.commands.execute({ 'counter:increment': { by: 3 } });
        expect(slice.get().count).toBe(3);

        const exit1 = await app.stop('test');
        expect(exit1).toBe(0);
        const exit2 = await app.stop('test-again');
        expect(exit2).toBe(0);
        app = undefined;
      },
    );

    it(
      'resolves deviceName from config `name`, else falls back to the OS hostname',
      async () => {
        app = await createApp({
          configRaw: {
            'data-dir': dataDir,
            name: 'kitchen-pi',
          },
          logger: silentLogger,
          plugins: [counterPlugin],
        });
        expect(app.deviceName).toBe('kitchen-pi');
        app = undefined;

        const fallback = await createApp({
          configRaw: { 'data-dir': dataDir },
          logger: silentLogger,
          plugins: [counterPlugin],
        });
        expect(fallback.deviceName).toBe(hostname());
      },
    );

    it(
      'throws from start() on plugin onStart failure and runs teardown',
      async () => {
        const failing = {
          name: 'failing',
          onStart() {
            throw new Error('boom');
          },
        };
        app = await createApp({
          configRaw: { 'data-dir': dataDir },
          logger: silentLogger,
          plugins: [failing],
        });
        await expect(app.start()).rejects.toThrow('boom');
        const exit = await app.stop('after-failure');
        expect(exit).toBe(0);
        app = undefined;
      },
    );

    it(
      'start() is fatal when trustProxy overlaps auth.trustedNetworks (runs before setupAll)',
      async () => {
        const authStub = {
          name: 'auth',
          configSchema: z.object({
            trustedNetworks: z
              .object({
                admin: z.array(z.string()).default([]),
                operator: z.array(z.string()).default([]),
                viewer: z.array(z.string()).default([]),
              })
              .prefault({}),
          }),
        };
        const restApiStub = {
          name: 'rest-api',
          configSchema: z.object({ trustProxy: z.array(z.string()).default([]) }),
        };
        app = await createApp({
          configRaw: {
            'data-dir': dataDir,
            auth: { trustedNetworks: { admin: ['10.0.0.5/32'] } },
            'rest-api': { trustProxy: ['10.0.0.0/8'] },
          },
          logger: silentLogger,
          plugins: [
            authStub,
            restApiStub,
          ],
        });
        await expect(app.start()).rejects.toThrow(/overlaps/);
        app = undefined;
      },
    );

    it(
      'throws synchronously from createApp on invalid core config',
      async () => {
        await expect(createApp({
          configRaw: { 'data-dir': 42 },
          logger: silentLogger,
          plugins: [],
        })).rejects.toThrow(/Invalid core config/);
      },
    );

    it(
      'writes config + settings JSON Schemas to dataDir on start',
      async () => {
        app = await createApp({
          configRaw: { 'data-dir': dataDir },
          logger: silentLogger,
          plugins: [counterPlugin],
        });
        await app.start();

        const configSchema = JSON.parse(await readFile(
          join(
            dataDir,
            'config.schema.json',
          ),
          'utf8',
        )) as Record<string, unknown>;
        const settingsSchema = JSON.parse(await readFile(
          join(
            dataDir,
            'settings.schema.json',
          ),
          'utf8',
        )) as Record<string, unknown>;

        expect(configSchema).toHaveProperty('$schema');
        expect(settingsSchema).toHaveProperty('counter');
      },
    );

    it(
      'lets a plugin call a method of a plugin it depends on, in onStart and in a command',
      async () => {
        const {
          provider,
          consumer,
          received,
          sent,
        } = createSessionPlugins();
        app = await createApp({
          configRaw: { 'data-dir': dataDir },
          logger: silentLogger,
          plugins: [
            consumer,
            provider,
          ],
        });

        await app.start();
        expect(received).toHaveLength(1);

        await app.commands.execute({ 'acme-user:send': { text: 'hello' } });
        expect(sent).toEqual(['main sent hello']);
        expect(received).toHaveLength(2);
        expect(received[1]).toBe(received[0]);
        expect(await app.methods.acme.getSession()).toBe(received[0]);
      },
    );

    it(
      'fails the start when a plugin calls the methods of a plugin that provides none',
      async () => {
        const { consumer } = createSessionPlugins();
        app = await createApp({
          configRaw: { 'data-dir': dataDir },
          logger: silentLogger,
          plugins: [
            consumer,
            { name: 'acme' },
          ],
        });

        await expect(app.start()).rejects.toMatchObject({
          name: 'MethodsNotProvidedError',
          metadata: { plugin: 'acme' },
        });
      },
    );

    it(
      'fails the start with a TypeError as cause when a plugin calls the methods of a plugin that is not registered and not a dependency',
      async () => {
        const { consumer } = createSessionPlugins();
        app = await createApp({
          configRaw: { 'data-dir': dataDir },
          logger: silentLogger,
          plugins: [
            {
              ...consumer,
              dependencies: [],
            },
          ],
        });

        await expect(app.start()).rejects.toMatchObject({
          name: 'PluginStartFailedError',
          metadata: { plugin: 'acme-user' },
          cause: expect.any(TypeError),
        });
      },
    );
  },
);
