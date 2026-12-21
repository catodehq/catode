import { rm } from 'node:fs/promises';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { PluginManager } from '@/core/plugin';
import { createTestHarness } from '@/core/testing';
import { channelsPlugin } from './channelsPlugin';
import type {
  Channel,
  ChannelsState,
} from './types';

const sample: Channel = {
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
        await rm(
          dataDir,
          {
            recursive: true,
            force: true,
          },
        );
      }
    });

    it(
      'creates a channel and stores it in the channels slice',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-channels-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        await manager.startAll();

        await harness.commands.execute({ 'channels:create': sample });

        const state = harness.store.slice<ChannelsState>('channels').get();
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
        await manager.startAll();

        await harness.commands.execute({ 'channels:create': sample });
        await expect(harness.commands.execute({ 'channels:create': sample })).rejects.toThrow(/already exists/);
      },
    );

    it(
      'rejects invalid names at the Zod boundary',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-channels-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        await manager.startAll();

        await expect(harness.commands.execute({
          'channels:create': {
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
        await manager.startAll();

        await expect(harness.commands.execute({
          'channels:create': {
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
        await manager.startAll();

        await harness.commands.execute({ 'channels:create': sample });
        await harness.commands.execute({
          'channels:update': {
            name: 'news',
            patch: {
              url: 'https://example.com/world-news',
              interactive: true,
            },
          },
        });

        const state = harness.store.slice<ChannelsState>('channels').get();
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
        await manager.startAll();

        await harness.commands.execute({
          'channels:create': {
            name: 'kiosk',
            url: 'https://example.com/kiosk',
            privileged: true,
            interactive: true,
          },
        });
        await harness.commands.execute({
          'channels:update': {
            name: 'kiosk',
            patch: { url: 'https://example.com/kiosk-2' },
          },
        });

        const state = harness.store.slice<ChannelsState>('channels').get();
        expect(state.kiosk).toEqual({
          name: 'kiosk',
          url: 'https://example.com/kiosk-2',
          privileged: true,
          interactive: true,
        });
      },
    );

    it(
      'rejects updates to nonexistent channels',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-channels-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        await manager.startAll();

        await expect(harness.commands.execute({
          'channels:update': {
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
        await manager.startAll();

        await harness.commands.execute({ 'channels:create': sample });
        await harness.commands.execute({
          'channels:delete': { name: 'news' },
        });

        const state = harness.store.slice<ChannelsState>('channels').get();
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
        await manager.startAll();

        await expect(harness.commands.execute({
          'channels:delete': { name: 'ghost' },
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
        await manager.startAll();

        await first.commands.execute({ 'channels:create': sample });
        await first.store.flush();

        const second = await createTestHarness({
          prefix: 'catode-channels-',
          dataDir,
        });
        const restarted = new PluginManager(second.managerContext);
        restarted.register(channelsPlugin);
        await restarted.setupAll();
        await second.store.rehydrate();
        await restarted.startAll();

        const state = second.store.slice<ChannelsState>('channels').get();
        expect(state.news).toEqual(sample);
      },
    );
  },
);
