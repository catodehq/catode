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
import {
  packageDir,
  readRegistry,
  writeRegistry,
} from './registry';
import {
  formatPluginUpdates,
  updateInstalledPlugins,
} from './update';
import type { PluginSource } from './update';

describe(
  'updateInstalledPlugins',
  () => {
    let pluginsDir: string;
    let installs: string[];
    let installedAs: (boolean | undefined)[];
    let latest: Record<string, string>;
    let source: PluginSource;

    const seed = async (
      packageName: string,
      entry: {
        spec?: string;
        enabled?: boolean;
        version: string;
      },
    ): Promise<void> => {
      const manifestDir = join(
        packageDir(
          pluginsDir,
          packageName,
        ),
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
        JSON.stringify({ version: entry.version }),
      );
      await writeRegistry(
        pluginsDir,
        {
          ...await readRegistry(pluginsDir),
          [packageName]: {
            spec: entry.spec ?? packageName,
            enabled: entry.enabled ?? true,
          },
        },
      );
    };

    const update = (only?: string) => updateInstalledPlugins(
      pluginsDir,
      {
        source,
        bundled: [],
        only,
      },
    );

    beforeEach(async () => {
      pluginsDir = await mkdtemp(join(
        tmpdir(),
        'catode-plugin-update-',
      ));
      installs = [];
      installedAs = [];
      latest = {};
      source = {
        latestVersion: (packageName) => {
          const version = latest[packageName];
          return version === undefined
            ? Promise.reject(new Error(`${packageName} is not in the registry`))
            : Promise.resolve(version);
        },
        install: (
          _pluginsDir,
          spec,
          options,
        ) => {
          installs.push(spec);
          installedAs.push(options.enabled);
          return Promise.resolve(spec);
        },
      };
    });

    afterEach(async () => {
      await rm(
        pluginsDir,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'installs the newest version of a plugin that was installed by name',
      async () => {
        await seed(
          '@acme/menu',
          { version: '1.0.0' },
        );
        latest['@acme/menu'] = '1.2.0';

        expect(await update()).toEqual([
          {
            packageName: '@acme/menu',
            result: 'updated',
            from: '1.0.0',
            to: '1.2.0',
          },
        ]);
        expect(installs).toEqual(['@acme/menu']);
      },
    );

    it(
      'leaves a plugin alone that is already the newest version',
      async () => {
        await seed(
          'menu',
          { version: '1.2.0' },
        );
        latest['menu'] = '1.2.0';

        expect(await update()).toEqual([
          {
            packageName: 'menu',
            result: 'current',
            version: '1.2.0',
          },
        ]);
        expect(installs).toEqual([]);
      },
    );

    it(
      'skips a plugin pinned to a version, a tarball or a directory, and says which',
      async () => {
        await seed(
          'by-version',
          {
            spec: 'by-version@1.0.0',
            version: '1.0.0',
          },
        );
        await seed(
          'from-tarball',
          {
            spec: '/srv/plugins/from-tarball-1.0.0.tgz',
            version: '1.0.0',
          },
        );
        latest['by-version'] = '2.0.0';
        latest['from-tarball'] = '2.0.0';

        expect(await update()).toEqual([
          {
            packageName: 'by-version',
            result: 'skipped',
            reason: 'pinned to by-version@1.0.0',
          },
          {
            packageName: 'from-tarball',
            result: 'skipped',
            reason: 'pinned to /srv/plugins/from-tarball-1.0.0.tgz',
          },
        ]);
        expect(installs).toEqual([]);
      },
    );

    it(
      'updates a disabled plugin that is named, and keeps it disabled',
      async () => {
        await seed(
          'menu',
          {
            enabled: false,
            version: '1.0.0',
          },
        );
        latest['menu'] = '2.0.0';

        expect(await update('menu')).toEqual([
          {
            packageName: 'menu',
            result: 'updated',
            from: '1.0.0',
            to: '2.0.0',
          },
        ]);
        expect(installedAs).toEqual([false]);
      },
    );

    it(
      'skips a disabled plugin when all plugins are updated',
      async () => {
        await seed(
          'menu',
          {
            enabled: false,
            version: '1.0.0',
          },
        );
        latest['menu'] = '2.0.0';

        expect(await update()).toEqual([
          {
            packageName: 'menu',
            result: 'skipped',
            reason: 'disabled',
          },
        ]);
        expect(installs).toEqual([]);
      },
    );

    it(
      'reports a plugin that could not be updated and carries on with the others',
      async () => {
        await seed(
          'broken',
          { version: '1.0.0' },
        );
        await seed(
          'menu',
          { version: '1.0.0' },
        );
        latest['broken'] = '2.0.0';
        latest['menu'] = '2.0.0';
        source.install = (
          _pluginsDir,
          spec,
        ) => {
          if (spec === 'broken') {
            return Promise.reject(new Error('needs @catode/catode ~9.0.0'));
          }
          installs.push(spec);
          return Promise.resolve(spec);
        };

        expect(await update()).toEqual([
          {
            packageName: 'broken',
            result: 'failed',
            error: 'needs @catode/catode ~9.0.0',
          },
          {
            packageName: 'menu',
            result: 'updated',
            from: '1.0.0',
            to: '2.0.0',
          },
        ]);
        expect(installs).toEqual(['menu']);
      },
    );

    it(
      'reports a plugin whose newest version cannot be looked up',
      async () => {
        await seed(
          'unpublished',
          { version: '1.0.0' },
        );

        expect(await update()).toEqual([
          {
            packageName: 'unpublished',
            result: 'failed',
            error: 'unpublished is not in the registry',
          },
        ]);
      },
    );

    it(
      'updates only the named plugin, and refuses a name that is not installed',
      async () => {
        await seed(
          'menu',
          { version: '1.0.0' },
        );
        await seed(
          'other',
          { version: '1.0.0' },
        );
        latest['menu'] = '2.0.0';
        latest['other'] = '2.0.0';

        expect((await update('menu')).map((entry) => entry.packageName)).toEqual(['menu']);
        expect(installs).toEqual(['menu']);
        await expect(update('missing')).rejects.toMatchObject({ name: 'PluginNotInstalledError' });
      },
    );

    it(
      'has nothing to do without installed plugins',
      async () => {
        expect(await update()).toEqual([]);
      },
    );
  },
);

describe(
  'formatPluginUpdates',
  () => {
    it(
      'writes one aligned line per plugin',
      () => {
        expect(formatPluginUpdates([
          {
            packageName: '@catode/plugin-renderer',
            result: 'updated',
            from: '0.1.0',
            to: '0.1.1',
          },
          {
            packageName: 'menu',
            result: 'current',
            version: '2.0.0',
          },
          {
            packageName: 'pinned',
            result: 'skipped',
            reason: 'pinned to pinned@1.0.0',
          },
          {
            packageName: 'broken',
            result: 'failed',
            error: 'no network',
          },
        ])).toEqual([
          '@catode/plugin-renderer  0.1.0 -> 0.1.1',
          'menu                     2.0.0, already the newest',
          'pinned                   skipped, pinned to pinned@1.0.0',
          'broken                   FAILED  no network',
        ]);
      },
    );
  },
);
