import {
  access,
  mkdtemp,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';
import { cmd } from '@/core/command';
import type { Plugin } from '@/core/plugin';
import { removeTestDataDir } from '@/core/testing';
import { z } from '@/core/zod';
import { plugin as managedChannelsPlugin } from '@/plugins/managed-channels';
import { startTestGateway } from './testGateway';
import type { TestGateway } from './testGateway';

const boardConfigSchema = z.object({ first: z.number().default(1) });
type BoardConfig = z.infer<typeof boardConfigSchema>;

function createBoardPlugin(seen: {
  config?: BoardConfig;
  cleanedUp?: boolean;
} = {}): Plugin<BoardConfig> {
  return {
    name: 'board',
    dependencies: ['channels'],
    configSchema: boardConfigSchema,
    onRegister: (context) => {
      context.settings.register(z.object({ title: z.string().default('Now serving') }));
    },
    onStart: (context) => {
      seen.config = context.config;
      context.onCleanup(() => {
        seen.cleanedUp = true;
      });
      context.methods.channels.provide(
        context,
        [
          {
            name: 'main',
            url: 'https://example.com/board',
          },
        ],
      );
    },
  };
}

describe(
  'startTestGateway',
  () => {
    let gateway: TestGateway | undefined;

    afterEach(async () => {
      await gateway?.stop();
      gateway = undefined;
    });

    it(
      'starts a plugin together with the bundled plugins it depends on',
      async () => {
        gateway = await startTestGateway({ plugins: [createBoardPlugin()] });
        expect(gateway.store.slice('channels').get()).toHaveProperty('board:main');
      },
    );

    it(
      'adds what a dependency depends on',
      async () => {
        gateway = await startTestGateway({
          plugins: [
            {
              name: 'signpost',
              dependencies: ['addresses'],
            },
          ],
        });
        expect(gateway.store.getSliceNames()).toEqual(expect.arrayContaining([
          'addresses',
          'host-info',
        ]));
      },
    );

    it(
      'adds no bundled plugin that nothing depends on',
      async () => {
        gateway = await startTestGateway({ plugins: [createBoardPlugin()] });
        expect(gateway.store.getSliceNames()).not.toContain('layouts');
      },
    );

    it(
      'gives each plugin its part of the config',
      async () => {
        const seen: { config?: BoardConfig } = {};
        gateway = await startTestGateway({
          plugins: [createBoardPlugin(seen)],
          config: { board: { first: 100 } },
        });
        expect(seen.config).toEqual({ first: 100 });
      },
    );

    it(
      'has the commands of the settings and the scheduler',
      async () => {
        gateway = await startTestGateway({ plugins: [createBoardPlugin()] });
        await gateway.commands.execute(cmd(
          'settings:set',
          {
            plugin: 'board',
            patch: { title: 'Next' },
          },
        ));
        expect(gateway.settings.get('board')).toEqual({ title: 'Next' });
        await expect(gateway.commands.execute(cmd(
          'scheduler:cancel',
          { id: 'board:none' },
        ))).resolves.toBeUndefined();
      },
    );

    it(
      'stops the plugins and deletes its data directory',
      async () => {
        const seen: { cleanedUp?: boolean } = {};
        const started = await startTestGateway({ plugins: [createBoardPlugin(seen)] });
        await started.stop();
        expect(seen.cleanedUp).toBe(true);
        await expect(access(started.dataDir)).rejects.toThrow();
      },
    );

    it(
      'starts on a data directory the test gives and leaves it there',
      async () => {
        const dataDir = await mkdtemp(join(
          tmpdir(),
          'catode-test-gateway-',
        ));
        try {
          const first = await startTestGateway({
            plugins: [managedChannelsPlugin],
            dataDir,
          });
          await first.commands.execute(cmd(
            'managed-channels:create',
            {
              name: 'menu',
              url: 'https://example.com/menu',
            },
          ));
          await first.stop();

          gateway = await startTestGateway({
            plugins: [managedChannelsPlugin],
            dataDir,
          });
          expect(gateway.store.slice('channels').get()).toHaveProperty('menu');
        } finally {
          await gateway?.stop();
          gateway = undefined;
          await removeTestDataDir(dataDir);
        }
      },
    );

    it(
      'fails like a gateway for a dependency that is neither given nor bundled',
      async () => {
        await expect(startTestGateway({
          plugins: [
            {
              name: 'orphan',
              dependencies: ['nowhere'],
            },
          ],
        })).rejects.toThrow(/nowhere/);
      },
    );
  },
);
