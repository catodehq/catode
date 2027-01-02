import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { PluginManager } from '@/core/plugin';
import { describeResource } from '@/core/resource';
import {
  createTestHarness,
  removeTestDataDir,
} from '@/core/testing';
import { plugin as channelsPlugin } from '@/plugins/channels';
import {
  managedChannelsPlugin,
  managedChannels,
} from './managedChannelsPlugin';
import type {
  ManagedChannel,
  ManagedChannelsState,
} from './types';

const sample: ManagedChannel = {
  name: 'news',
  url: 'https://example.com/news',
  privileged: false,
  interactive: false,
};

describe(
  'ChannelsPlugin',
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
      'creates a channel and stores it in the channels slice',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-channels-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        manager.register(managedChannelsPlugin);
        await manager.startAll();

        await harness.commands.execute({ 'managed-channels:create': sample });

        const state = harness.store.slice<ManagedChannelsState>('managed-channels').get();
        expect(state.news).toEqual(sample);
      },
    );

    it(
      'rejects duplicate channel names',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-channels-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        manager.register(managedChannelsPlugin);
        await manager.startAll();

        await harness.commands.execute({ 'managed-channels:create': sample });
        await expect(harness.commands.execute({ 'managed-channels:create': sample })).rejects.toThrow(/already exists/);
      },
    );

    it(
      'rejects invalid names at the Zod boundary',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-channels-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        manager.register(managedChannelsPlugin);
        await manager.startAll();

        await expect(harness.commands.execute({
          'managed-channels:create': {
            name: '-leading-dash',
            url: 'https://example.com',
          },
        })).rejects.toThrow(/Invalid args/);
      },
    );

    it(
      'rejects invalid URLs',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-channels-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        manager.register(managedChannelsPlugin);
        await manager.startAll();

        await expect(harness.commands.execute({
          'managed-channels:create': {
            name: 'broken',
            url: 'not a url',
          },
        })).rejects.toThrow(/Invalid args/);
      },
    );

    it(
      'updates a channel by merging the patch',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-channels-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        manager.register(managedChannelsPlugin);
        await manager.startAll();

        await harness.commands.execute({ 'managed-channels:create': sample });
        await harness.commands.execute({
          'managed-channels:update': {
            name: 'news',
            patch: {
              url: 'https://example.com/world-news',
              interactive: true,
            },
          },
        });

        const state = harness.store.slice<ManagedChannelsState>('managed-channels').get();
        expect(state.news).toEqual({
          name: 'news',
          url: 'https://example.com/world-news',
          privileged: false,
          interactive: true,
        });
      },
    );

    it(
      'preserves booleans absent from an update patch',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-channels-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        manager.register(managedChannelsPlugin);
        await manager.startAll();

        await harness.commands.execute({
          'managed-channels:create': {
            name: 'kiosk',
            url: 'https://example.com/kiosk',
            privileged: true,
            interactive: true,
          },
        });
        await harness.commands.execute({
          'managed-channels:update': {
            name: 'kiosk',
            patch: { url: 'https://example.com/kiosk-2' },
          },
        });

        const state = harness.store.slice<ManagedChannelsState>('managed-channels').get();
        expect(state.kiosk).toEqual({
          name: 'kiosk',
          url: 'https://example.com/kiosk-2',
          privileged: true,
          interactive: true,
        });
      },
    );

    it(
      'removes a field the patch sets to null',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-channels-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        manager.register(managedChannelsPlugin);
        await manager.startAll();

        await harness.commands.execute({
          'managed-channels:create': {
            name: 'kiosk',
            url: 'https://example.com/kiosk',
            privileged: true,
            script: 'document.title = "kiosk";',
            css: 'body { margin: 0 }',
            variables: { room: 'attic' },
          },
        });
        await harness.commands.execute({
          'managed-channels:update': {
            name: 'kiosk',
            patch: {
              script: null,
              variables: null,
              privileged: null,
            },
          },
        });

        expect(harness.store.slice<ManagedChannelsState>('managed-channels').get().kiosk).toEqual({
          name: 'kiosk',
          url: 'https://example.com/kiosk',
          privileged: false,
          interactive: false,
          css: 'body { margin: 0 }',
        });
        expect(harness.store.slice<Record<string, unknown>>('channels').get()['kiosk']).not.toHaveProperty('script');
      },
    );

    it(
      'refuses null for the url',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-channels-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        manager.register(managedChannelsPlugin);
        await manager.startAll();

        await harness.commands.execute({ 'managed-channels:create': sample });
        await expect(harness.commands.execute({
          'managed-channels:update': {
            name: 'news',
            patch: { url: null },
          },
        })).rejects.toMatchObject({ name: 'InvalidCommandArgsError' });
      },
    );

    it(
      'rejects updates to nonexistent channels',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-channels-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        manager.register(managedChannelsPlugin);
        await manager.startAll();

        await expect(harness.commands.execute({
          'managed-channels:update': {
            name: 'ghost',
            patch: { url: 'https://example.com' },
          },
        })).rejects.toThrow(/not found/);
      },
    );

    it(
      'deletes a channel',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-channels-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        manager.register(managedChannelsPlugin);
        await manager.startAll();

        await harness.commands.execute({ 'managed-channels:create': sample });
        await harness.commands.execute({
          'managed-channels:delete': { name: 'news' },
        });

        const state = harness.store.slice<ManagedChannelsState>('managed-channels').get();
        expect(state.news).toBeUndefined();
      },
    );

    it(
      'rejects deletes for unknown channels',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-channels-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        manager.register(managedChannelsPlugin);
        await manager.startAll();

        await expect(harness.commands.execute({
          'managed-channels:delete': { name: 'ghost' },
        })).rejects.toThrow(/not found/);
      },
    );

    it(
      'persists channels across restart',
      async () => {
        const first = await createTestHarness({ prefix: 'catode-channels-' });
        dataDir = first.dataDir;
        const manager = new PluginManager(first.managerContext);
        manager.register(channelsPlugin);
        manager.register(managedChannelsPlugin);
        await manager.startAll();

        await first.commands.execute({ 'managed-channels:create': sample });
        await first.store.flush();

        const second = await createTestHarness({
          prefix: 'catode-channels-',
          dataDir,
        });
        const restarted = new PluginManager(second.managerContext);
        restarted.register(channelsPlugin);
        restarted.register(managedChannelsPlugin);
        await restarted.setupAll();
        await second.store.rehydrate();
        await restarted.startAll();

        const state = second.store.slice<ManagedChannelsState>('managed-channels').get();
        expect(state.news).toEqual(sample);
      },
    );

    it(
      'describes a page and a form whose fields say what they hold',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-channels-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        manager.register(managedChannelsPlugin);
        await manager.startAll();

        const described = describeResource(
          managedChannels.resource,
          'managed-channels',
          {
            command: (name) => harness.commands.getDefinition(name),
            query: (name) => harness.queries.getDefinition(name),
          },
        );

        expect(described).toMatchObject({
          kind: 'collection',
          page: {
            label: 'Channels',
            noun: 'channel',
            text: 'url',
          },
          delete: { force: true },
        });
        const fields = (described.kind === 'collection' ? described.create?.schema : undefined) as {
          properties: Record<string, Record<string, unknown>>;
          required: string[];
        };
        expect(Object.keys(fields.properties)).toEqual([
          'name',
          'url',
          'description',
          'privileged',
          'interactive',
          'script',
          'css',
          'variables',
        ]);
        expect(fields.required).toEqual([
          'name',
          'url',
        ]);
        expect(fields.properties.url).toMatchObject({
          title: 'URL',
          format: 'uri',
        });
        expect(fields.properties.script).toMatchObject({ contentMediaType: 'text/javascript' });
        expect(fields.properties.css).toMatchObject({ contentMediaType: 'text/css' });
        expect(fields.properties.privileged).toMatchObject({
          type: 'boolean',
          default: false,
        });
      },
    );
  },
);
