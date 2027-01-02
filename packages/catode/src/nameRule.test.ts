import {
  mkdir,
  readdir,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { PluginManager } from '@/core/plugin';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { plugin as addressesPlugin } from '@/plugins/addresses';
import { plugin as certsPlugin } from '@/plugins/certs';
import { plugin as channelsPlugin } from '@/plugins/channels';
import { plugin as cronPlugin } from '@/plugins/cron';
import { plugin as hostInfoPlugin } from '@/plugins/host-info';
import { plugin as layersPlugin } from '@/plugins/layers';
import { plugin as layoutsPlugin } from '@/plugins/layouts';
import { plugin as managedChannelsPlugin } from '@/plugins/managed-channels';
import { plugin as notificationsPlugin } from '@/plugins/notifications';
import { plugin as outputsPlugin } from '@/plugins/outputs';
import { plugin as scriptsPlugin } from '@/plugins/scripts';
import { plugin as webhooksPlugin } from '@/plugins/webhooks';

const area = {
  x: 0,
  y: 0,
  width: 100,
  height: 100,
};

const command = { 'layouts:show': { name: 'main' } };

const namingCommands = (name: string): [string, Record<string, unknown>][] => [
  [
    'managed-channels:create',
    {
      name,
      url: 'https://example.com/',
    },
  ],
  [
    'outputs:display',
    {
      output: name,
      channel: null,
    },
  ],
  [
    'layouts:create',
    {
      name,
      areas: {},
    },
  ],
  [
    'layouts:create',
    {
      name: 'named-area',
      areas: { [name]: area },
    },
  ],
  [
    'cron:create',
    {
      name,
      schedule: '0 8 * * *',
      command,
    },
  ],
  [
    'scripts:create',
    {
      name,
      steps: [],
    },
  ],
  [
    'webhooks:create',
    {
      name,
      command,
    },
  ],
  [
    'certs:create',
    {
      name,
      fingerprint: 'sha256/AAAA',
    },
  ],
  [
    'notifications:show',
    {
      id: name,
      title: 'Hello',
    },
  ],
];

describe(
  'the name rule in the commands that give a name',
  () => {
    let harness: TestHarness;
    let manager: PluginManager;

    beforeEach(async () => {
      harness = await createTestHarness({
        prefix: 'catode-names-',
        plugins: [hostInfoPlugin],
      });
      manager = new PluginManager(harness.managerContext);
      for (const plugin of [
        hostInfoPlugin,
        addressesPlugin,
        channelsPlugin,
        managedChannelsPlugin,
        outputsPlugin,
        layoutsPlugin,
        cronPlugin,
        scriptsPlugin,
        webhooksPlugin,
        certsPlugin,
        layersPlugin,
        notificationsPlugin,
      ]) {
        manager.register(plugin);
      }
      await manager.startAll();
    });

    afterEach(async () => {
      await manager.stopAll();
      await harness.cleanup();
    });

    it.each(namingCommands('Restaurant_Menu').map(([
      name,
      args,
    ]) => ({
      name,
      args,
    })))(
      '$name refuses a name with an upper-case letter and an underscore',
      async ({
        name,
        args,
      }) => {
        await expect(harness.commands.execute({ [name]: args })).rejects.toMatchObject({
          name: 'InvalidCommandArgsError',
          message: expect.stringContaining('lower-case letters and digits') as string,
        });
      },
    );

    it.each(namingCommands('restaurant-menu').map(([
      name,
      args,
    ]) => ({
      name,
      args,
    })))(
      '$name takes lower-case words joined by a dash',
      async ({
        name,
        args,
      }) => {
        await expect(harness.commands.execute({ [name]: args })).resolves.not.toThrow();
      },
    );

    it.each([
      'outputs:flash',
      'outputs:cancel-flash',
    ])(
      '%s takes the output a flash is laid over, never a flash: name',
      async (name) => {
        await expect(harness.commands.execute({
          [name]: {
            output: 'flash:main',
            channel: 'news',
            duration: '30s',
          },
        })).rejects.toMatchObject({ name: 'InvalidCommandArgsError' });
      },
    );

    it(
      'sets a stored file aside when a name in it does not fit',
      async () => {
        const stateDir = join(
          harness.dataDir,
          'state',
        );
        await mkdir(
          stateDir,
          { recursive: true },
        );
        await writeFile(
          join(
            stateDir,
            'outputs.json',
          ),
          JSON.stringify({ Main: { channel: 'news' } }),
        );
        await writeFile(
          join(
            stateDir,
            'scripts.json',
          ),
          JSON.stringify({
            Morning: {
              name: 'Morning',
              steps: [],
            },
          }),
        );

        await harness.store.rehydrate();

        expect(harness.store.slice('outputs').get()).toEqual({});
        expect(harness.store.slice('scripts').get()).toEqual({});
        expect((await readdir(stateDir)).filter((file) => file.endsWith('.invalid')).sort()).toEqual([
          'outputs.json.invalid',
          'scripts.json.invalid',
        ]);
      },
    );
  },
);
