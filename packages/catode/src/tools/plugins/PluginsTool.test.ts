import {
  mkdir,
  mkdtemp,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { runCli } from '@/cli';
import { installPlugin } from '@/core/installedPlugins';
import { writeLeftOutPlugins } from '@/core/plugin';
import type { LeftOutPlugin } from '@/core/plugin';
import { formatInstalledPlugins } from './PluginsTool';

const leftOutBoom: LeftOutPlugin = {
  plugin: 'boom',
  phase: 'onStart',
  message: 'start exploded',
  time: '2026-12-26T00:00:00.000Z',
};

describe(
  'formatInstalledPlugins',
  () => {
    it(
      'says next to a package\'s state that the last gateway start left its plugin out',
      () => {
        expect(formatInstalledPlugins(
          [
            {
              packageName: 'catode-plugin-boom',
              spec: 'catode-plugin-boom',
              enabled: true,
              version: '1.0.0',
              plugin: { name: 'boom' },
            },
            {
              packageName: 'catode-plugin-fine',
              spec: 'catode-plugin-fine',
              enabled: true,
              version: '2.0.0',
              plugin: { name: 'fine' },
            },
            {
              packageName: 'catode-plugin-off',
              spec: 'catode-plugin-off',
              enabled: false,
            },
            {
              packageName: 'catode-plugin-broken',
              spec: 'catode-plugin-broken',
              enabled: true,
              error: 'does not export a catode plugin',
            },
          ],
          [leftOutBoom],
        )).toEqual([
          'catode-plugin-boom@1.0.0  enabled  plugin \'boom\'  left out at the last gateway start (onStart): start exploded',
          'catode-plugin-fine@2.0.0  enabled  plugin \'fine\'',
          'catode-plugin-off@?  disabled',
          'catode-plugin-broken@?  FAILED  does not export a catode plugin',
        ]);
      },
    );
  },
);

describe(
  'catode plugins list',
  () => {
    let root: string;
    let dataDir: string;

    beforeEach(async () => {
      root = await mkdtemp(join(
        tmpdir(),
        'catode-plugins-tool-',
      ));
      dataDir = join(
        root,
        'data',
      );
    });

    afterEach(async () => {
      vi.restoreAllMocks();
      await rm(
        root,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'reads the gateway\'s record of the plugins it left out',
      async () => {
        const source = join(
          root,
          'catode-plugin-boom',
        );
        await mkdir(source);
        await writeFile(
          join(
            source,
            'package.json',
          ),
          JSON.stringify({
            name: 'catode-plugin-boom',
            version: '1.2.3',
            type: 'module',
            main: 'index.js',
            peerDependencies: { '@catode/catode': '*' },
          }),
        );
        await writeFile(
          join(
            source,
            'index.js',
          ),
          'export const plugin = { name: \'boom\' };',
        );
        await installPlugin(
          join(
            dataDir,
            'plugins',
          ),
          source,
        );
        await writeLeftOutPlugins(
          dataDir,
          [leftOutBoom],
        );
        const stdout: string[] = [];
        vi.spyOn(
          process.stdout,
          'write',
        ).mockImplementation((chunk) => {
          stdout.push(String(chunk));
          return true;
        });

        await runCli({
          argv: [
            'plugins',
            'list',
            '--data-dir',
            dataDir,
          ],
          plugins: [],
        });

        expect(stdout.join('')).toBe('catode-plugin-boom@1.2.3  enabled  plugin \'boom\'  left out at the last gateway start (onStart): start exploded\n');
      },
      60_000,
    );
  },
);
