import { execFileSync } from 'node:child_process';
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
} from 'vitest';
import type {
  PluginSource,
  PluginUpdate,
} from '@/core/installedPlugins';
import { renderUnit } from '@/core/service';
import type { ServiceHost } from '@/core/service';
import {
  finishUpdate,
  formatFinish,
  isComplete,
  updateInstallation,
} from './updateTool';

describe(
  'updateInstallation',
  () => {
    let root: string;
    let home: string;
    let appRoot: string;

    const packRelease = async (version: string): Promise<string> => {
      const source = join(
        root,
        `release-${version}`,
      );
      await mkdir(
        source,
        { recursive: true },
      );
      await writeFile(
        join(
          source,
          'package.json',
        ),
        JSON.stringify({
          name: '@catode/catode',
          version,
        }),
      );
      execFileSync(
        'npm',
        [
          'pack',
          source,
          '--pack-destination',
          root,
        ],
        { stdio: 'ignore' },
      );
      return join(
        root,
        `catode-catode-${version}.tgz`,
      );
    };

    beforeEach(async () => {
      root = await mkdtemp(join(
        tmpdir(),
        'catode-update-',
      ));
      home = join(
        root,
        'home',
      );
      appRoot = join(
        home,
        'app',
        'node_modules',
        '@catode',
        'catode',
      );
      await mkdir(
        join(
          home,
          'app',
        ),
        { recursive: true },
      );
      execFileSync(
        'npm',
        [
          'install',
          await packRelease('3.0.0'),
          '--prefix',
          join(
            home,
            'app',
          ),
          '--no-audit',
          '--no-fund',
        ],
        { stdio: 'ignore' },
      );
    });

    afterEach(async () => {
      await rm(
        root,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'replaces the installed service package in place',
      async () => {
        expect(await updateInstallation({
          home,
          hostRoot: appRoot,
          spec: await packRelease('3.1.0'),
        })).toEqual({
          home,
          from: '3.0.0',
          to: '3.1.0',
        });
      },
      60_000,
    );

    it(
      'reports the same version twice when there is nothing newer',
      async () => {
        expect(await updateInstallation({
          home,
          hostRoot: appRoot,
          spec: await packRelease('3.0.0'),
        })).toEqual({
          home,
          from: '3.0.0',
          to: '3.0.0',
        });
      },
      60_000,
    );

    it(
      'refuses a catode that does not run from the installation it is asked to update',
      async () => {
        const checkout = join(
          root,
          'checkout',
        );
        await mkdir(checkout);
        await expect(updateInstallation({
          home,
          hostRoot: checkout,
          spec: 'irrelevant',
        })).rejects.toMatchObject({ name: 'UpdateUnsupportedError' });
        await expect(updateInstallation({
          home: undefined,
          hostRoot: appRoot,
          spec: 'irrelevant',
        })).rejects.toMatchObject({ name: 'UpdateUnsupportedError' });
      },
      60_000,
    );
  },
);

describe(
  'finishUpdate',
  () => {
    let root: string;
    let host: ServiceHost;
    let restarts: string[];
    let active: Set<string>;
    let staysDown: Set<string>;
    let pluginsDir: string;
    let source: PluginSource;
    let refreshDependencies: () => Promise<boolean>;

    const installUnit = async (
      tool: string,
      running: boolean,
    ): Promise<void> => {
      await writeFile(
        join(
          host.unitDir,
          `catode-${tool}.service`,
        ),
        renderUnit({
          home: host.home,
          tool,
          description: tool,
        }),
      );
      if (running) {
        active.add(`catode-${tool}.service`);
      }
    };

    const installPluginByName = async (
      packageName: string,
      version: string,
    ): Promise<void> => {
      const manifestDir = join(
        pluginsDir,
        'packages',
        packageName,
        'node_modules',
        packageName,
      );
      await mkdir(
        manifestDir,
        { recursive: true },
      );
      await writeFile(
        join(
          manifestDir,
          'package.json',
        ),
        JSON.stringify({ version }),
      );
      await writeFile(
        join(
          pluginsDir,
          'plugins.json',
        ),
        JSON.stringify({
          [packageName]: {
            spec: packageName,
            enabled: true,
          },
        }),
      );
    };

    const finish = (serviceReplaced: boolean) => finishUpdate({
      pluginsDir,
      bundled: [],
      source,
      refreshDependencies,
      serviceHost: host,
      serviceReplaced,
    });

    beforeEach(async () => {
      root = await mkdtemp(join(
        tmpdir(),
        'catode-finish-',
      ));
      restarts = [];
      active = new Set();
      staysDown = new Set();
      pluginsDir = join(
        root,
        'plugins',
      );
      const unitDir = join(
        root,
        'units',
      );
      await mkdir(unitDir);
      await mkdir(pluginsDir);
      const done = {
        code: 0,
        stdout: '',
        stderr: '',
      };
      host = {
        home: join(
          root,
          'home',
        ),
        unitDir,
        user: 'sign',
        settleMs: 0,
        systemd: {
          systemctl: (args) => {
            const unit = args.at(-1) ?? '';
            if (args[0] === 'is-active') {
              return Promise.resolve({
                ...done,
                code: active.has(unit) ? 0 : 3,
              });
            }
            if (args[0] === 'restart') {
              restarts.push(unit);
              if (staysDown.has(unit)) {
                active.delete(unit);
              }
            }
            return Promise.resolve(done);
          },
          loginctl: () => Promise.resolve(done),
          journalctl: () => Promise.resolve(0),
        },
      };
      source = {
        latestVersion: () => Promise.resolve('1.1.0'),
        install: (
          _pluginsDir,
          spec,
        ) => Promise.resolve(spec),
      };
      refreshDependencies = () => Promise.resolve(false);
    });

    afterEach(async () => {
      await rm(
        root,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'restarts every running service after the service was replaced, the gateway first',
      async () => {
        await installUnit(
          'renderer',
          true,
        );
        await installUnit(
          'gateway',
          true,
        );
        await installUnit(
          'webui',
          false,
        );

        const result = await finish(true);

        expect(restarts).toEqual([
          'catode-gateway.service',
          'catode-renderer.service',
        ]);
        expect(result.restarted).toEqual([
          'gateway',
          'renderer',
        ]);
        expect(isComplete(result)).toBe(true);
      },
    );

    it(
      'restarts nothing when neither the service nor a plugin changed',
      async () => {
        await installUnit(
          'gateway',
          true,
        );
        await installPluginByName(
          'menu',
          '1.1.0',
        );

        const result = await finish(false);

        expect(restarts).toEqual([]);
        expect(result.plugins.map((plugin) => plugin.result)).toEqual(['current']);
      },
    );

    it(
      'restarts the services when only a plugin was updated',
      async () => {
        await installUnit(
          'gateway',
          true,
        );
        await installPluginByName(
          'menu',
          '1.0.0',
        );

        const result = await finish(false);

        expect(result.plugins.map((plugin) => plugin.result)).toEqual(['updated']);
        expect(restarts).toEqual(['catode-gateway.service']);
      },
    );

    it(
      'restarts the services when only the packages below the service changed',
      async () => {
        await installUnit(
          'gateway',
          true,
        );
        refreshDependencies = () => Promise.resolve(true);

        const result = await finish(false);

        expect(result.dependencies).toEqual({ result: 'updated' });
        expect(restarts).toEqual(['catode-gateway.service']);
        expect(isComplete(result)).toBe(true);
      },
    );

    it(
      'brings the packages below the service up to date after the plugins and before the restart',
      async () => {
        await installUnit(
          'gateway',
          true,
        );
        await installPluginByName(
          'menu',
          '1.0.0',
        );
        const steps: string[] = [];
        source.install = (
          _pluginsDir,
          spec,
        ) => {
          steps.push('plugin');
          return Promise.resolve(spec);
        };
        refreshDependencies = () => {
          steps.push(
            'dependencies',
            ...restarts,
          );
          return Promise.resolve(true);
        };

        await finish(false);

        expect(steps).toEqual([
          'plugin',
          'dependencies',
        ]);
        expect(restarts).toEqual(['catode-gateway.service']);
      },
    );

    it(
      'reports packages below the service that could not be brought up to date and restarts all the same',
      async () => {
        await installUnit(
          'gateway',
          true,
        );
        refreshDependencies = () => Promise.reject(new Error('npm update exited with code 1'));

        const result = await finish(true);

        expect(result.dependencies).toEqual({
          result: 'failed',
          message: 'npm update exited with code 1',
        });
        expect(restarts).toEqual(['catode-gateway.service']);
        expect(isComplete(result)).toBe(false);
      },
    );

    it(
      'reports a service that did not come back up',
      async () => {
        await installUnit(
          'gateway',
          true,
        );
        await installUnit(
          'renderer',
          true,
        );
        staysDown.add('catode-renderer.service');

        const result = await finish(true);

        expect(result.restarted).toEqual(['gateway']);
        expect(result.down).toEqual(['renderer']);
        expect(isComplete(result)).toBe(false);
      },
    );

    it(
      'leaves the units of another installation alone',
      async () => {
        await writeFile(
          join(
            host.unitDir,
            'catode-gateway.service',
          ),
          renderUnit({
            home: '/somewhere/else',
            tool: 'gateway',
            description: 'gateway',
          }),
        );
        active.add('catode-gateway.service');

        await finish(true);

        expect(restarts).toEqual([]);
      },
    );
  },
);

describe(
  'formatFinish',
  () => {
    const updated: PluginUpdate = {
      packageName: 'menu',
      result: 'updated',
      from: '1.0.0',
      to: '1.1.0',
    };

    it(
      'lists the plugins, what was restarted and what stayed down',
      () => {
        expect(formatFinish({
          plugins: [
            updated,
            {
              packageName: 'pinned',
              result: 'skipped',
              reason: 'pinned to pinned@1.0.0',
            },
          ],
          dependencies: { result: 'updated' },
          restarted: [
            'gateway',
            'webui',
          ],
          down: ['renderer'],
        })).toBe([
          'Plugins:',
          '  menu    1.0.0 -> 1.1.0',
          '  pinned  skipped, pinned to pinned@1.0.0',
          'Updated the packages the service depends on.',
          'Restarted catode-gateway.service, catode-webui.service.',
          'catode-renderer.service is not running after the restart. See: catode renderer logs',
        ].join('\n'));
      },
    );

    it(
      'says nothing when there was nothing to do',
      () => {
        expect(formatFinish({
          plugins: [],
          dependencies: { result: 'unchanged' },
          restarted: [],
          down: [],
        })).toBe('');
      },
    );

    it(
      'says why the packages below the service were not brought up to date',
      () => {
        expect(formatFinish({
          plugins: [],
          dependencies: {
            result: 'failed',
            message: 'npm update exited with code 1',
          },
          restarted: ['gateway'],
          down: [],
        })).toBe([
          'The packages the service depends on were not updated: npm update exited with code 1',
          'Restarted catode-gateway.service.',
        ].join('\n'));
      },
    );
  },
);
