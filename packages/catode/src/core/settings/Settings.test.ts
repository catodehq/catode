import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { z } from 'zod';
import { CommandRegistry } from '@/core/command';
import {
  createTestHarness,
  removeTestDataDir,
} from '@/core/testing';

const screenSettingsSchema = z.object({
  rotation: z.enum([
    '0',
    '90',
    '180',
    '270',
  ]).default('0'),
  defaultChannelId: z.string().default(''),
});
type ScreenSettings = z.infer<typeof screenSettingsSchema>;

const buildHarness = (dataDir?: string): ReturnType<typeof createTestHarness> =>
  createTestHarness(dataDir
    ? {
        prefix: 'catode-settings-',
        dataDir,
      }
    : { prefix: 'catode-settings-' });

describe(
  'Settings',
  () => {
    let dataDir: string;

    beforeEach(() => {
      dataDir = '';
    });

    afterEach(async () => {
      if (dataDir) {
        await removeTestDataDir(dataDir);
      }
    });

    it(
      'returns schema defaults before any update',
      async () => {
        const harness = await buildHarness();
        dataDir = harness.dataDir;
        const handle = harness.settings
          .forPlugin('screen')
          .register<ScreenSettings>(screenSettingsSchema);

        expect(handle.get()).toEqual({
          rotation: '0',
          defaultChannelId: '',
        });
      },
    );

    it(
      'idempotently returns a handle when registering the same schema twice',
      async () => {
        const harness = await buildHarness();
        dataDir = harness.dataDir;
        const api = harness.settings.forPlugin('screen');
        const first = api.register<ScreenSettings>(screenSettingsSchema);
        const second = api.register<ScreenSettings>(screenSettingsSchema);
        expect(first.get()).toEqual(second.get());
      },
    );

    it(
      'throws when registering a different schema for the same plugin',
      async () => {
        const harness = await buildHarness();
        dataDir = harness.dataDir;
        const api = harness.settings.forPlugin('screen');
        api.register<ScreenSettings>(screenSettingsSchema);
        expect(() => api.register(z.object({ other: z.string().default('x') }))).toThrow(/already registered with a different schema/);
      },
    );

    it(
      'applies a valid patch via update and reflects it in get',
      async () => {
        const harness = await buildHarness();
        dataDir = harness.dataDir;
        const handle = harness.settings
          .forPlugin('screen')
          .register<ScreenSettings>(screenSettingsSchema);

        await handle.update({ rotation: '90' });
        expect(handle.get()).toEqual({
          rotation: '90',
          defaultChannelId: '',
        });
      },
    );

    it(
      'rejects an invalid patch and leaves state unchanged',
      async () => {
        const harness = await buildHarness();
        dataDir = harness.dataDir;
        const handle = harness.settings
          .forPlugin('screen')
          .register<ScreenSettings>(screenSettingsSchema);

        await expect(handle.update({ rotation: 'sideways' as ScreenSettings['rotation'] })).rejects.toThrow(/Invalid settings/);
        expect(handle.get()).toEqual({
          rotation: '0',
          defaultChannelId: '',
        });
      },
    );

    describe(
      'a patch with a key that names no setting',
      () => {
        it.each([
          [
            'with a value',
            { rotaton: '90' },
          ],
          [
            'that removes',
            { rotaton: null },
          ],
        ])(
          'is refused, %s, and nothing changes',
          async (
            _label,
            patch,
          ) => {
            const harness = await buildHarness();
            dataDir = harness.dataDir;
            const handle = harness.settings
              .forPlugin('screen')
              .register<ScreenSettings>(screenSettingsSchema);
            const changes: unknown[] = [];
            harness.bus.on(
              'settings:changed',
              (change) => {
                changes.push(change);
              },
            );

            await expect(harness.settings.update(
              'screen',
              {
                rotation: '180',
                ...patch,
              },
            )).rejects.toMatchObject({
              name: 'SettingsInvalidError',
              kind: 'invalid',
              message: expect.stringContaining('Unknown key: \'rotaton\'') as string,
            });
            expect(handle.get().rotation).toBe('0');
            expect(changes).toEqual([]);
          },
        );

        it(
          'is refused inside a setting that is an object, and named with its path',
          async () => {
            const harness = await buildHarness();
            dataDir = harness.dataDir;
            const schema = z.object({ hours: z.object({ from: z.string().default('08:00') }).prefault({}) });
            harness.settings.forPlugin('opening').register(schema);

            await expect(harness.settings.update(
              'opening',
              { hours: { form: '09:00' } },
            )).rejects.toMatchObject({
              name: 'SettingsInvalidError',
              message: expect.stringContaining('hours: Unknown key: \'form\'') as string,
            });
          },
        );

        it(
          'is taken where the setting is a record, which has no fixed keys',
          async () => {
            const harness = await buildHarness();
            dataDir = harness.dataDir;
            const schema = z.object({
              variables: z.record(
                z.string(),
                z.unknown(),
              ).optional(),
            });
            const handle = harness.settings.forPlugin('lock').register<z.infer<typeof schema>>(schema);

            await handle.update({ variables: { anything: 1 } });
            expect(handle.get().variables).toEqual({ anything: 1 });
          },
        );

        it(
          'does not count a key the stored settings still hold from an older version of the plugin',
          async () => {
            const harness = await buildHarness();
            dataDir = harness.dataDir;
            harness.bus.emit(
              'settings:changed',
              {
                plugin: 'screen',
                previous: undefined,
                next: {
                  rotation: '90',
                  brightness: 4,
                },
              },
            );
            const handle = harness.settings
              .forPlugin('screen')
              .register<ScreenSettings>(screenSettingsSchema);

            await handle.update({ defaultChannelId: 'news' });
            expect(handle.get()).toEqual({
              rotation: '90',
              defaultChannelId: 'news',
            });
          },
        );
      },
    );

    it(
      'reads stored settings the same way every time: without a key the schema dropped, with the default of one it gained',
      async () => {
        const harness = await buildHarness();
        dataDir = harness.dataDir;
        harness.bus.emit(
          'settings:changed',
          {
            plugin: 'screen',
            previous: undefined,
            next: {
              rotation: '90',
              brightness: 4,
            },
          },
        );
        const handle = harness.settings
          .forPlugin('screen')
          .register<ScreenSettings>(screenSettingsSchema);

        const first = handle.get();
        expect(first).toEqual({
          rotation: '90',
          defaultChannelId: '',
        });
        expect(handle.get()).toBe(first);
      },
    );

    it(
      'notifies subscribers on change with previous and next',
      async () => {
        const harness = await buildHarness();
        dataDir = harness.dataDir;
        const handle = harness.settings
          .forPlugin('screen')
          .register<ScreenSettings>(screenSettingsSchema);

        const calls: Array<{ next: string;
          previous: string; }> = [];
        handle.subscribe(
          (state) => state.rotation,
          (
            next,
            previous,
          ) => {
            calls.push({
              next,
              previous,
            });
          },
        );

        await handle.update({ rotation: '90' });
        expect(calls).toEqual([
          {
            next: '90',
            previous: '0',
          },
        ]);
      },
    );

    it(
      'does not fire subscribers when an unrelated plugin updates',
      async () => {
        const harness = await buildHarness();
        dataDir = harness.dataDir;
        const screen = harness.settings
          .forPlugin('screen')
          .register<ScreenSettings>(screenSettingsSchema);

        const otherSchema = z.object({ flag: z.boolean().default(false) });
        const other = harness.settings
          .forPlugin('other')
          .register<z.infer<typeof otherSchema>>(otherSchema);

        const screenCalls: unknown[] = [];
        screen.subscribe(
          (state) => state.rotation,
          (next) => {
            screenCalls.push(next);
          },
        );

        await other.update({ flag: true });
        expect(screenCalls).toEqual([]);
      },
    );

    it(
      'persists across rehydrate via the store snapshot',
      async () => {
        const harness = await buildHarness();
        dataDir = harness.dataDir;
        const handle = harness.settings
          .forPlugin('screen')
          .register<ScreenSettings>(screenSettingsSchema);

        await handle.update({
          rotation: '180',
          defaultChannelId: 'news',
        });
        await harness.store.flush();

        const restartedHarness = await buildHarness(dataDir);
        const restored = restartedHarness.settings
          .forPlugin('screen')
          .register<ScreenSettings>(screenSettingsSchema);
        await restartedHarness.store.rehydrate();

        expect(restored.get()).toEqual({
          rotation: '180',
          defaultChannelId: 'news',
        });
      },
    );

    it(
      'falls back to defaults and logs a warning when persisted data is invalid',
      async () => {
        const harness = await buildHarness();
        dataDir = harness.dataDir;
        const warnSpy = vi.spyOn(
          harness.logger,
          'warn',
        );

        harness.bus.emit(
          'settings:changed',
          {
            plugin: 'screen',
            previous: undefined,
            next: { rotation: 'sideways' },
          },
        );

        const handle = harness.settings
          .forPlugin('screen')
          .register<ScreenSettings>(screenSettingsSchema);

        expect(handle.get()).toEqual({
          rotation: '0',
          defaultChannelId: '',
        });
        expect(warnSpy).toHaveBeenCalledTimes(1);
      },
    );

    it(
      'exposes update through the settings:set command',
      async () => {
        const harness = await buildHarness();
        dataDir = harness.dataDir;
        const commands = new CommandRegistry();
        harness.settings.registerCommands(commands);

        const handle = harness.settings
          .forPlugin('screen')
          .register<ScreenSettings>(screenSettingsSchema);

        await commands.execute({
          'settings:set': {
            plugin: 'screen',
            patch: { rotation: '270' },
          },
        });
        expect(handle.get().rotation).toBe('270');
      },
    );

    it(
      'rejects update for an unregistered plugin',
      async () => {
        const harness = await buildHarness();
        dataDir = harness.dataDir;
        await expect(harness.settings.update(
          'ghost',
          { x: 1 },
        )).rejects.toMatchObject({
          name: 'UnknownSettingsError',
          metadata: { plugin: 'ghost' },
        });
      },
    );

    it(
      'global get(plugin) returns undefined for unregistered plugins',
      async () => {
        const harness = await buildHarness();
        dataDir = harness.dataDir;
        expect(harness.settings.get('ghost')).toBeUndefined();
      },
    );

    it(
      'pluginNames() lists every registered plugin in registration order',
      async () => {
        const harness = await buildHarness();
        dataDir = harness.dataDir;
        harness.settings.forPlugin('screen').register<ScreenSettings>(screenSettingsSchema);
        harness.settings.forPlugin('other').register(z.object({ flag: z.boolean().default(false) }));
        expect(harness.settings.pluginNames()).toEqual([
          'screen',
          'other',
        ]);
      },
    );

    it(
      'describeJsonSchema returns JSON Schema keyed by plugin name',
      async () => {
        const harness = await buildHarness();
        dataDir = harness.dataDir;
        harness.settings.forPlugin('screen').register<ScreenSettings>(screenSettingsSchema);

        const schemas = harness.settings.describeJsonSchema();
        expect(Object.keys(schemas)).toEqual(['screen']);
        const screen = schemas.screen as {
          type: string;
          properties?: Record<string, unknown>;
        };
        expect(screen.type).toBe('object');
        expect(Object.keys(screen.properties ?? {})).toEqual([
          'rotation',
          'defaultChannelId',
        ]);
      },
    );

    it(
      'PluginSettingsApi exposes the global accessors (get, describeJsonSchema, pluginNames)',
      async () => {
        const harness = await buildHarness();
        dataDir = harness.dataDir;
        harness.settings.forPlugin('screen').register<ScreenSettings>(screenSettingsSchema);

        const otherApi = harness.settings.forPlugin('other');
        expect(otherApi.pluginNames()).toContain('screen');
        expect(otherApi.get('screen')).toEqual({
          rotation: '0',
          defaultChannelId: '',
        });
        expect(otherApi.describeJsonSchema()).toHaveProperty('screen');
      },
    );
  },
);
