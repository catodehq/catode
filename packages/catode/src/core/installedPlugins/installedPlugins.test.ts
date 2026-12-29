import { execFileSync } from 'node:child_process';
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  rm,
  symlink,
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
import type { Plugin } from '@/core/plugin';
import { writePackage } from '@/test-fixtures/pluginPackage';
import { findHostRoot } from './host';
import { findClash } from './load';
import {
  readRegistry,
  writeRegistry,
} from './registry';
import {
  inspectInstalledPlugins,
  installPlugin,
  loadInstalledPlugins,
  removePlugin,
  setPluginEnabled,
} from './index';

describe(
  'installed plugins',
  () => {
    let root: string;
    let dataDir: string;
    let dir: string;
    let argv: string[];

    const prefixOf = (packageName: string): string => join(
      dir,
      'packages',
      packageName.replace(
        '/',
        '+',
      ),
    );

    beforeEach(async () => {
      root = await mkdtemp(join(
        tmpdir(),
        'catode-installed-plugins-',
      ));
      dataDir = join(
        root,
        'data',
      );
      dir = join(
        dataDir,
        'plugins',
      );
      argv = [
        '--data-dir',
        dataDir,
      ];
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
      'loads nothing from a data dir that has no plugins',
      async () => {
        expect(await loadInstalledPlugins({ argv })).toEqual({
          plugins: [],
          failures: [],
        });
      },
    );

    it(
      'refuses a plugin whose name cannot be a URL segment',
      async () => {
        const source = await writePackage(
          root,
          'catode-plugin-odd',
          'export const plugin = { name: \'my/plugin\' };',
        );
        await expect(installPlugin(
          dir,
          source,
        )).rejects.toThrow(/names its plugin 'my\/plugin'/);
        expect(await readRegistry(dir)).toEqual({});
      },
    );

    it(
      'installs a package without enabling it when asked to',
      async () => {
        const source = await writePackage(
          root,
          'catode-plugin-greeter',
          'export const plugin = { name: \'greeter\' };',
        );

        await installPlugin(
          dir,
          source,
          { enabled: false },
        );

        expect(await readRegistry(dir)).toEqual({
          'catode-plugin-greeter': {
            spec: source,
            enabled: false,
          },
        });
        expect((await loadInstalledPlugins({ argv })).plugins).toEqual([]);
      },
      60_000,
    );

    it(
      'installs a package, enables it, and loads its plugin export',
      async () => {
        const source = await writePackage(
          root,
          'catode-plugin-greeter',
          'export const plugin = { name: \'greeter\' };',
        );

        expect(await installPlugin(
          dir,
          source,
        )).toBe('catode-plugin-greeter');
        expect(await readRegistry(dir)).toEqual({
          'catode-plugin-greeter': {
            spec: source,
            enabled: true,
          },
        });

        const loaded = await loadInstalledPlugins({ argv });
        expect(loaded.failures).toEqual([]);
        expect(loaded.plugins.map((plugin) => plugin.name)).toEqual(['greeter']);

        const [entry] = await inspectInstalledPlugins(dir);
        expect(entry).toMatchObject({
          packageName: 'catode-plugin-greeter',
          version: '1.2.3',
          enabled: true,
        });
      },
      30_000,
    );

    it(
      'links the running service in as the plugin\'s @catode/catode',
      async () => {
        const source = await writePackage(
          root,
          'catode-plugin-greeter',
          'export const plugin = { name: \'greeter\' };',
        );
        await installPlugin(
          dir,
          source,
        );
        await loadInstalledPlugins({ argv });

        const target = await readlink(join(
          prefixOf('catode-plugin-greeter'),
          'node_modules',
          '@catode',
          'catode',
        ));
        expect(target.endsWith(join(
          'packages',
          'catode',
        ))).toBe(true);
      },
      30_000,
    );

    it(
      'does not import a disabled plugin, and loads it again once enabled',
      async () => {
        const source = await writePackage(
          root,
          'catode-plugin-loud',
          'globalThis.catodeLoudImports = (globalThis.catodeLoudImports ?? 0) + 1;\n'
          + 'export const plugin = { name: \'loud\' };',
        );
        const imports = (): number => (globalThis as { catodeLoudImports?: number }).catodeLoudImports ?? 0;
        await installPlugin(
          dir,
          source,
        );
        const afterInstall = imports();

        await setPluginEnabled(
          dir,
          'catode-plugin-loud',
          false,
        );
        const disabled = await inspectInstalledPlugins(dir);
        expect(disabled[0]?.enabled).toBe(false);
        expect(disabled[0]?.plugin).toBeUndefined();
        expect((await loadInstalledPlugins({ argv })).plugins).toEqual([]);
        expect(imports()).toBe(afterInstall);

        await setPluginEnabled(
          dir,
          'catode-plugin-loud',
          true,
        );
        expect((await loadInstalledPlugins({ argv })).plugins).toHaveLength(1);
      },
      30_000,
    );

    it(
      'refuses and rolls back a package that exports no plugin',
      async () => {
        const source = await writePackage(
          root,
          'catode-plugin-empty',
          'export const nothing = 1;',
        );
        await expect(installPlugin(
          dir,
          source,
        )).rejects.toMatchObject({ name: 'PluginExportMissingError' });
        expect(await readRegistry(dir)).toEqual({});
        expect(await inspectInstalledPlugins(dir)).toEqual([]);
      },
      30_000,
    );

    it(
      'reports a plugin that cannot be loaded instead of throwing',
      async () => {
        await writeRegistry(
          dir,
          {
            'catode-plugin-ghost': {
              spec: 'catode-plugin-ghost',
              enabled: true,
            },
          },
        );
        const loaded = await loadInstalledPlugins({ argv });
        expect(loaded.plugins).toEqual([]);
        expect(loaded.failures).toHaveLength(1);
        expect(loaded.failures[0]?.packageName).toBe('catode-plugin-ghost');
      },
    );

    it(
      'refuses and rolls back a package that reuses a bundled plugin name or CLI verb',
      async () => {
        const bundled: Plugin[] = [
          {
            name: 'channels',
            resources: [
              {
                name: 'channels',
                slice: 'channels',
                key: 'name',
              },
            ],
          },
        ];
        const cases = [
          'export const plugin = { name: \'channels\' };',
          'export const plugin = { name: \'quack\', tools: [{ name: \'doctor\', description: \'\' }] };',
          'export const plugin = { name: \'hijack\', tools: [{ name: \'channels\', description: \'\' }] };',
        ];
        for (const [
          index,
          source,
        ] of cases.entries()) {
          await expect(installPlugin(
            dir,
            await writePackage(
              root,
              `catode-plugin-clash-${index.toString()}`,
              source,
            ),
            { bundled },
          )).rejects.toMatchObject({ name: 'PluginClashError' });
        }
        expect(await readRegistry(dir)).toEqual({});
      },
      60_000,
    );

    it(
      'refuses a plugin whose REST path is reserved or belongs to another plugin',
      () => {
        const routes = (): void => undefined;
        const withRoutes: Plugin = {
          name: 'outputs',
          httpRoutes: routes,
        };
        expect(findClash(
          {
            name: 'settings',
            httpRoutes: routes,
          },
          [],
        )).toBe('REST path \'/settings\' is already taken');
        expect(findClash(
          {
            name: 'intruder',
            resources: [
              {
                kind: 'singleton',
                name: 'outputs',
                slice: 'intruder',
              },
            ],
          },
          [withRoutes],
        )).toBe('REST path \'/outputs\' is already taken');
        expect(findClash(
          { name: 'changes' },
          [withRoutes],
        )).toBeUndefined();
      },
    );

    it(
      'refuses a plugin whose resource declares an action under the name of a generated verb',
      () => {
        const rooms = (actions: Record<string, string>): Plugin => ({
          name: 'rooms',
          resources: [
            {
              name: 'rooms',
              slice: 'rooms',
              key: 'name',
              actions,
            },
          ],
        });
        expect(findClash(
          rooms({ list: 'rooms:list' }),
          [],
        )).toBe('resource \'rooms\' declares action \'list\': an action name is lower-case letters, digits and \'-\', and none of list, get, create, update, delete');
        expect(findClash(
          rooms({ 'Ring Bell': 'rooms:ring' }),
          [],
        )).toContain('declares action \'Ring Bell\'');
        expect(findClash(
          rooms({ 'ring-bell': 'rooms:ring' }),
          [],
        )).toBeUndefined();
      },
    );

    it(
      'leaves out a plugin that clashes with one loaded before it, and says why',
      async () => {
        for (const packageName of [
          'catode-plugin-a',
          'catode-plugin-b',
        ]) {
          await installPlugin(
            dir,
            await writePackage(
              root,
              packageName,
              'export const plugin = { name: \'twin\' };',
            ),
          ).catch(() => undefined);
        }
        // Simulates a clash that appears later, e.g. after the service gains a plugin of that name.
        await writeRegistry(
          dir,
          {
            'catode-plugin-a': {
              spec: 'a',
              enabled: true,
            },
          },
        );
        const loaded = await loadInstalledPlugins({
          argv,
          bundled: [{ name: 'twin' }],
        });
        expect(loaded.plugins).toEqual([]);
        expect(loaded.failures).toEqual([
          {
            packageName: 'catode-plugin-a',
            error: 'plugin name \'twin\' is already taken',
          },
        ]);

        const self = await loadInstalledPlugins({ argv });
        expect((await inspectInstalledPlugins(
          dir,
          self.plugins,
        ))[0]?.error).toBeUndefined();
      },
      60_000,
    );

    const addPrepack = async (
      source: string,
      build: string,
    ): Promise<void> => {
      const manifestPath = join(
        source,
        'package.json',
      );
      const manifest = JSON.parse(await readFile(
        manifestPath,
        'utf8',
      )) as Record<string, unknown>;
      await writeFile(
        manifestPath,
        JSON.stringify({
          ...manifest,
          scripts: { prepack: 'node build.mjs' },
        }),
      );
      await writeFile(
        join(
          source,
          'build.mjs',
        ),
        build,
      );
    };

    it(
      'installs a directory whose prepack script builds the entry file and prints, brackets included',
      async () => {
        const source = await writePackage(
          root,
          'catode-plugin-built',
          '',
        );
        await rm(join(
          source,
          'index.js',
        ));
        await addPrepack(
          source,
          [
            'import { writeFileSync } from \'node:fs\';',
            'console.log(\'building\');',
            'console.log(\'[{"name":"not-the-package","filename":"not-the-tarball.tgz"}]\');',
            'console.log(\'{ entries: [ \');',
            'writeFileSync(\'index.js\', \'export const plugin = { name: "built" };\');',
            'console.log(\'done\');',
          ].join('\n'),
        );

        expect(await installPlugin(
          dir,
          source,
        )).toBe('catode-plugin-built');
        expect(await readFile(
          join(
            prefixOf('catode-plugin-built'),
            'node_modules',
            'catode-plugin-built',
            'index.js',
          ),
          'utf8',
        )).toContain('name: "built"');
        const loaded = await loadInstalledPlugins({ argv });
        expect(loaded.failures).toEqual([]);
        expect(loaded.plugins.map((plugin) => plugin.name)).toEqual(['built']);
      },
      60_000,
    );

    it(
      'reports what a failing prepack script printed, and installs nothing',
      async () => {
        const source = await writePackage(
          root,
          'catode-plugin-broken-build',
          'export const plugin = { name: \'broken-build\' };',
        );
        await addPrepack(
          source,
          [
            'console.log(\'compiling\');',
            'console.error(\'src/index.ts(3,1): the build broke here\');',
            'process.exit(2);',
          ].join('\n'),
        );

        const failure = await installPlugin(
          dir,
          source,
        ).catch((error: unknown) => error);
        expect(failure).toMatchObject({ name: 'PluginNpmFailedError' });
        expect((failure as Error).message).toContain(`npm pack ${source} failed:`);
        expect((failure as Error).message).toContain('compiling');
        expect((failure as Error).message).toContain('src/index.ts(3,1): the build broke here');
        expect(await readRegistry(dir)).toEqual({});
        expect(await readdir(join(
          dir,
          'packages',
        ))).toEqual([]);
      },
      60_000,
    );

    it(
      'copies a directory, so later edits to it need a reinstall, which then takes effect',
      async () => {
        const source = await writePackage(
          root,
          'catode-plugin-copied',
          'export const plugin = { name: \'copied\', description: \'first\' };',
        );
        await installPlugin(
          dir,
          source,
        );
        const installedEntry = join(
          prefixOf('catode-plugin-copied'),
          'node_modules',
          'catode-plugin-copied',
        );
        expect((await lstat(installedEntry)).isSymbolicLink()).toBe(false);

        await writeFile(
          join(
            source,
            'index.js',
          ),
          'export const plugin = { name: \'copied\', description: \'second\' };',
        );
        await installPlugin(
          dir,
          source,
        );
        expect(await readFile(
          join(
            installedEntry,
            'index.js',
          ),
          'utf8',
        )).toContain('second');
        expect(Object.keys(await readRegistry(dir))).toEqual(['catode-plugin-copied']);
      },
      60_000,
    );

    it(
      'refuses a plugin whose peer range excludes the running service',
      async () => {
        const source = await writePackage(
          root,
          'catode-plugin-future',
          'export const plugin = { name: \'future\' };',
          '^99.0.0',
        );
        await expect(installPlugin(
          dir,
          source,
        )).rejects.toMatchObject({ name: 'PluginNpmFailedError' });
        expect(await readRegistry(dir)).toEqual({});
      },
      30_000,
    );

    it(
      'gives every plugin its own prefix and host link, and leaves a correct link alone',
      async () => {
        const link = join(
          prefixOf('catode-plugin-one'),
          'node_modules',
          '@catode',
          'catode',
        );
        await installPlugin(
          dir,
          await writePackage(
            root,
            'catode-plugin-one',
            'export const plugin = { name: \'one\' };',
          ),
        );
        await installPlugin(
          dir,
          await writePackage(
            root,
            'catode-plugin-two',
            'export const plugin = { name: \'two\' };',
          ),
        );
        await removePlugin(
          dir,
          'catode-plugin-two',
        );
        await expect(lstat(prefixOf('catode-plugin-two'))).rejects.toMatchObject({ code: 'ENOENT' });
        expect((await lstat(link)).isSymbolicLink()).toBe(true);

        const before = (await lstat(link)).ino;
        await Promise.all([
          loadInstalledPlugins({ argv }),
          loadInstalledPlugins({ argv }),
          loadInstalledPlugins({ argv }),
        ]);
        expect((await lstat(link)).ino).toBe(before);
      },
      60_000,
    );

    it(
      'uses plugins-dir when it is set, independent of the data dir',
      async () => {
        const elsewhere = join(
          root,
          'elsewhere',
        );
        await installPlugin(
          elsewhere,
          await writePackage(
            root,
            'catode-plugin-greeter',
            'export const plugin = { name: \'greeter\' };',
          ),
        );
        expect((await loadInstalledPlugins({ argv })).plugins).toEqual([]);
        const loaded = await loadInstalledPlugins({
          argv: [
            ...argv,
            '--plugins-dir',
            elsewhere,
          ],
        });
        expect(loaded.plugins.map((plugin) => plugin.name)).toEqual(['greeter']);
      },
      30_000,
    );

    it(
      'loads from a plugins directory the service cannot write, and reports instead of loading when the host link is stale there',
      async () => {
        await installPlugin(
          dir,
          await writePackage(
            root,
            'catode-plugin-greeter',
            'export const plugin = { name: \'greeter\' };',
          ),
        );
        const scope = join(
          prefixOf('catode-plugin-greeter'),
          'node_modules',
          '@catode',
        );
        await chmod(
          dir,
          0o555,
        );
        await chmod(
          scope,
          0o555,
        );
        try {
          expect((await loadInstalledPlugins({ argv })).plugins).toHaveLength(1);

          await chmod(
            scope,
            0o755,
          );
          await rm(join(
            scope,
            'catode',
          ));
          await symlink(
            root,
            join(
              scope,
              'catode',
            ),
          );
          await chmod(
            scope,
            0o555,
          );
          const stale = await loadInstalledPlugins({ argv });
          expect(stale.plugins).toEqual([]);
          expect(stale.failures).toHaveLength(1);
        } finally {
          await chmod(
            dir,
            0o755,
          );
          await chmod(
            scope,
            0o755,
          );
        }
      },
      30_000,
    );

    it(
      'stops loading a plugin once the service no longer satisfies its peer range, without importing it',
      async () => {
        const source = await writePackage(
          root,
          'catode-plugin-aging',
          'globalThis.catodeAgingImports = (globalThis.catodeAgingImports ?? 0) + 1;\n'
          + 'export const plugin = { name: \'aging\' };',
        );
        await installPlugin(
          dir,
          source,
        );
        const imports = (): number => (globalThis as { catodeAgingImports?: number }).catodeAgingImports ?? 0;
        const before = imports();

        // What a service upgrade looks like from the plugin's side: its range no longer matches.
        await writeFile(
          join(
            prefixOf('catode-plugin-aging'),
            'node_modules',
            'catode-plugin-aging',
            'package.json',
          ),
          JSON.stringify({
            name: 'catode-plugin-aging',
            version: '1.2.3',
            type: 'module',
            main: 'index.js',
            peerDependencies: { '@catode/catode': '^1.0.0' },
          }),
        );
        const loaded = await loadInstalledPlugins({ argv });
        expect(loaded.plugins).toEqual([]);
        expect(loaded.failures[0]?.error).toMatch(/needs @catode\/catode \^1\.0\.0, but this is /u);
        expect(imports()).toBe(before);
      },
      30_000,
    );

    it(
      'refuses a package that does not declare the service as a peer dependency',
      async () => {
        const source = await writePackage(
          root,
          'catode-plugin-loose',
          'export const plugin = { name: \'loose\' };',
        );
        await writeFile(
          join(
            source,
            'package.json',
          ),
          JSON.stringify({
            name: 'catode-plugin-loose',
            version: '1.0.0',
            type: 'module',
            main: 'index.js',
          }),
        );
        await expect(installPlugin(
          dir,
          source,
        )).rejects.toMatchObject({ name: 'PluginIncompatibleError' });
        expect(await readRegistry(dir)).toEqual({});
      },
      30_000,
    );

    it(
      'installs from a tarball',
      async () => {
        const source = await writePackage(
          root,
          'catode-plugin-packed',
          'export const plugin = { name: \'packed\' };',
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
        const downloaded = join(
          root,
          'catode-plugin-packed-1.2.3.tgz',
        );
        expect(await installPlugin(
          dir,
          downloaded,
        )).toBe('catode-plugin-packed');
        expect((await loadInstalledPlugins({ argv })).plugins.map((plugin) => plugin.name)).toEqual(['packed']);

        const prefix = prefixOf('catode-plugin-packed');
        const manifest = JSON.parse(await readFile(
          join(
            prefix,
            'package.json',
          ),
          'utf8',
        )) as { dependencies: Record<string, string> };
        expect(manifest.dependencies['catode-plugin-packed']).toBe('file:catode-plugin-packed-1.2.3.tgz');
        expect((await lstat(join(
          prefix,
          'catode-plugin-packed-1.2.3.tgz',
        ))).isFile()).toBe(true);

        await removePlugin(
          dir,
          'catode-plugin-packed',
        );
        await expect(lstat(prefix)).rejects.toMatchObject({ code: 'ENOENT' });
      },
      30_000,
    );

    it(
      'replaces a plugin installed from one directory with the same version from another',
      async () => {
        const first = await writePackage(
          join(
            root,
            'first',
          ),
          'catode-plugin-twin',
          'export const plugin = { name: \'twin-one\' };',
        );
        const second = await writePackage(
          join(
            root,
            'second',
          ),
          'catode-plugin-twin',
          'export const plugin = { name: \'twin-two\' };',
        );
        await installPlugin(
          dir,
          first,
        );
        expect(await installPlugin(
          dir,
          second,
        )).toBe('catode-plugin-twin');
        expect((await readRegistry(dir))['catode-plugin-twin']?.spec).toBe(second);
      },
      30_000,
    );

    it(
      'installs and removes other plugins around one that no longer supports the service',
      async () => {
        await installPlugin(
          dir,
          await writePackage(
            root,
            'catode-plugin-stale',
            'export const plugin = { name: \'stale\' };',
          ),
        );
        await writeFile(
          join(
            prefixOf('catode-plugin-stale'),
            'node_modules',
            'catode-plugin-stale',
            'package.json',
          ),
          JSON.stringify({
            name: 'catode-plugin-stale',
            version: '1.2.3',
            type: 'module',
            main: 'index.js',
            peerDependencies: { '@catode/catode': '^1.0.0' },
          }),
        );

        await installPlugin(
          dir,
          await writePackage(
            root,
            'catode-plugin-fresh',
            'export const plugin = { name: \'fresh\' };',
          ),
        );
        const loaded = await loadInstalledPlugins({ argv });
        expect(loaded.plugins.map((plugin) => plugin.name)).toEqual(['fresh']);
        expect(loaded.failures.map((failure) => failure.packageName)).toEqual(['catode-plugin-stale']);

        await removePlugin(
          dir,
          'catode-plugin-stale',
        );
        expect((await loadInstalledPlugins({ argv })).failures).toEqual([]);
      },
      60_000,
    );

    it(
      'keeps the installed version when a reinstall fails',
      async () => {
        const source = await writePackage(
          root,
          'catode-plugin-steady',
          'export const plugin = { name: \'steady\' };',
        );
        await installPlugin(
          dir,
          source,
        );
        await writePackage(
          root,
          'catode-plugin-steady',
          'export const plugin = { name: \'steady\' };',
          '^99.0.0',
        );
        await expect(installPlugin(
          dir,
          source,
        )).rejects.toMatchObject({ name: 'PluginNpmFailedError' });

        expect((await loadInstalledPlugins({ argv })).plugins.map((plugin) => plugin.name)).toEqual(['steady']);
        expect((await readdir(join(
          dir,
          'packages',
        )))).toEqual(['catode-plugin-steady']);
      },
      60_000,
    );

    it(
      'installs a scoped package, linked or copied, under one flat directory name',
      async () => {
        const source = await writePackage(
          root,
          '@acme/catode-plugin-scoped',
          'export const plugin = { name: \'scoped\' };',
        );
        for (const link of [
          true,
          false,
        ]) {
          expect(await installPlugin(
            dir,
            source,
            { link },
          )).toBe('@acme/catode-plugin-scoped');
          expect((await lstat(join(
            dir,
            'packages',
            '@acme+catode-plugin-scoped',
            'node_modules',
            '@acme',
            'catode-plugin-scoped',
          ))).isSymbolicLink()).toBe(link);
          expect((await loadInstalledPlugins({ argv })).plugins.map((plugin) => plugin.name)).toEqual(['scoped']);
        }
      },
      60_000,
    );

    it(
      'symlinks a directory installed with link, so a rebuild needs no reinstall',
      async () => {
        const source = await writePackage(
          root,
          'catode-plugin-linked',
          'export const plugin = { name: \'linked\' };',
        );
        await installPlugin(
          dir,
          source,
          { link: true },
        );
        const installedAt = join(
          prefixOf('catode-plugin-linked'),
          'node_modules',
          'catode-plugin-linked',
        );
        expect((await lstat(installedAt)).isSymbolicLink()).toBe(true);
        expect((await loadInstalledPlugins({ argv })).plugins.map((plugin) => plugin.name)).toEqual(['linked']);
      },
      30_000,
    );

    describe(
      'a linked plugin and the catode found from its folder',
      () => {
        const hostIn = (source: string): string => join(
          source,
          'node_modules',
          '@catode',
          'catode',
        );
        const writeOtherCatode = async (source: string): Promise<void> => {
          await mkdir(
            hostIn(source),
            { recursive: true },
          );
          await writeFile(
            join(
              hostIn(source),
              'package.json',
            ),
            JSON.stringify({
              name: '@catode/catode',
              version: '0.0.0',
            }),
          );
        };

        it(
          'is installed and loaded when that catode is the running one',
          async () => {
            const source = await writePackage(
              root,
              'catode-plugin-own-host',
              'export const plugin = { name: \'own-host\' };',
            );
            await mkdir(
              join(
                hostIn(source),
                '..',
              ),
              { recursive: true },
            );
            await symlink(
              await findHostRoot(),
              hostIn(source),
              'dir',
            );

            await installPlugin(
              dir,
              source,
              { link: true },
            );
            expect((await loadInstalledPlugins({ argv })).plugins.map((plugin) => plugin.name)).toEqual(['own-host']);
          },
          30_000,
        );

        it(
          'is refused when that catode is another copy, and installs as a copy without link',
          async () => {
            const source = await writePackage(
              root,
              'catode-plugin-other-host',
              'export const plugin = { name: \'other-host\' };',
            );
            await writeOtherCatode(source);

            await expect(installPlugin(
              dir,
              source,
              { link: true },
            )).rejects.toMatchObject({
              name: 'PluginLinkMismatchError',
              message: expect.stringContaining(`is linked from ${source}, where @catode/catode is ${hostIn(source)}`) as string,
            });
            expect(await readRegistry(dir)).toEqual({});
            expect(await readdir(join(
              dir,
              'packages',
            ))).toEqual([]);

            await installPlugin(
              dir,
              source,
            );
            expect((await loadInstalledPlugins({ argv })).plugins.map((plugin) => plugin.name)).toEqual(['other-host']);
          },
          60_000,
        );

        it(
          'is refused when the other copy is in a folder above the plugin',
          async () => {
            const workspace = join(
              root,
              'workspace',
            );
            const source = await writePackage(
              join(
                workspace,
                'packages',
              ),
              'catode-plugin-hoisted',
              'export const plugin = { name: \'hoisted\' };',
            );
            await writeOtherCatode(workspace);

            await expect(installPlugin(
              dir,
              source,
              { link: true },
            )).rejects.toMatchObject({ name: 'PluginLinkMismatchError' });
          },
          30_000,
        );

        it(
          'is reported and not loaded once another copy appears in its folder',
          async () => {
            const source = await writePackage(
              root,
              'catode-plugin-later-copy',
              'export const plugin = { name: \'later-copy\' };',
            );
            await installPlugin(
              dir,
              source,
              { link: true },
            );
            await writeOtherCatode(source);

            const loaded = await loadInstalledPlugins({ argv });
            expect(loaded.plugins).toEqual([]);
            expect(loaded.failures).toEqual([
              {
                packageName: 'catode-plugin-later-copy',
                error: expect.stringContaining('install it here without --link') as string,
              },
            ]);
          },
          30_000,
        );
      },
    );

    it(
      'reports an unreadable registry as a failure and loads nothing',
      async () => {
        await mkdir(
          dir,
          { recursive: true },
        );
        await writeFile(
          join(
            dir,
            'plugins.json',
          ),
          '{ not json',
        );
        const loaded = await loadInstalledPlugins({ argv });
        expect(loaded.plugins).toEqual([]);
        expect(loaded.failures).toHaveLength(1);
      },
    );

    it(
      'removes an installed plugin and rejects names it does not know',
      async () => {
        const source = await writePackage(
          root,
          'catode-plugin-greeter',
          'export const plugin = { name: \'greeter\' };',
        );
        await installPlugin(
          dir,
          source,
        );
        await removePlugin(
          dir,
          'catode-plugin-greeter',
        );
        expect(await readRegistry(dir)).toEqual({});
        expect((await loadInstalledPlugins({ argv })).plugins).toEqual([]);

        await expect(removePlugin(
          dir,
          'catode-plugin-greeter',
        )).rejects.toMatchObject({ name: 'PluginNotInstalledError' });
        await expect(setPluginEnabled(
          dir,
          'nope',
          true,
        )).rejects.toMatchObject({ name: 'PluginNotInstalledError' });
      },
      30_000,
    );
  },
);
