import {
  mkdir,
  mkdtemp,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import {
  delimiter,
  join,
} from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { resolveNpm } from './npm';

describe(
  'resolveNpm',
  () => {
    let root: string;

    beforeEach(async () => {
      root = await mkdtemp(join(
        tmpdir(),
        'catode-npm-',
      ));
      await mkdir(
        join(
          root,
          'runtime',
          'bin',
        ),
        { recursive: true },
      );
      await writeFile(
        join(
          root,
          'runtime',
          'bin',
          'node',
        ),
        '',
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
      'runs the npm shipped beside the running Node, through that Node, even when reached by a symlink',
      async () => {
        const cli = join(
          root,
          'runtime',
          'lib',
          'node_modules',
          'npm',
          'bin',
          'npm-cli.js',
        );
        await mkdir(
          join(
            cli,
            '..',
          ),
          { recursive: true },
        );
        await writeFile(
          cli,
          '',
        );
        const linked = join(
          root,
          'node',
        );
        await symlink(
          join(
            root,
            'runtime',
            'bin',
            'node',
          ),
          linked,
        );

        const npm = await resolveNpm(linked);
        expect(npm.command).toBe(linked);
        expect(npm.prefixArgs).toEqual([cli]);
        expect(npm.env['PATH']?.split(delimiter)[0]).toBe(join(
          root,
          'runtime',
          'bin',
        ));
      },
    );

    describe(
      'the npm settings file',
      () => {
        const node = (): string => join(
          root,
          'runtime',
          'bin',
          'node',
        );

        it(
          'is the npmrc of the installation when CATODE_HOME is set, whether the file exists or not',
          async () => {
            const npm = await resolveNpm(
              node(),
              { CATODE_HOME: root },
            );
            expect(npm.env['NPM_CONFIG_USERCONFIG']).toBe(join(
              root,
              'npmrc',
            ));
          },
        );

        it(
          'is left to npm when CATODE_HOME is not set',
          async () => {
            const npm = await resolveNpm(
              node(),
              { CATODE_HOME: '' },
            );
            expect(npm.env).not.toHaveProperty('NPM_CONFIG_USERCONFIG');
          },
        );

        it.each([
          ['NPM_CONFIG_USERCONFIG'],
          ['npm_config_userconfig'],
          [
            'NPM_CONFIG_USERCONFIG',
            'npm_config_userconfig',
            'Npm_Config_Userconfig',
          ],
        ])(
          'is the npmrc of the installation also when the environment names another file in %s',
          async (...variables) => {
            const npm = await resolveNpm(
              node(),
              {
                CATODE_HOME: root,
                ...Object.fromEntries(variables.map((variable) => [
                  variable,
                  '/home/someone/.npmrc',
                ])),
              },
            );
            expect(Object.entries(npm.env).filter(([name]) => name.toLowerCase() === 'npm_config_userconfig')).toEqual([
              [
                'NPM_CONFIG_USERCONFIG',
                join(
                  root,
                  'npmrc',
                ),
              ],
            ]);
          },
        );

        it(
          'is the one the environment names when CATODE_HOME is not set',
          async () => {
            const npm = await resolveNpm(
              node(),
              {
                CATODE_HOME: '',
                npm_config_userconfig: '/home/someone/.npmrc',
              },
            );
            expect(npm.env['npm_config_userconfig']).toBe('/home/someone/.npmrc');
            expect(npm.env).not.toHaveProperty('NPM_CONFIG_USERCONFIG');
          },
        );

        it(
          'does not replace another npm variable of the environment',
          async () => {
            const npm = await resolveNpm(
              node(),
              {
                CATODE_HOME: root,
                NPM_CONFIG_REGISTRY: 'http://registry.example/',
              },
            );
            expect(npm.env['NPM_CONFIG_REGISTRY']).toBe('http://registry.example/');
          },
        );
      },
    );

    it(
      'falls back to npm on PATH when the Node install ships none',
      async () => {
        const npm = await resolveNpm(join(
          root,
          'runtime',
          'bin',
          'node',
        ));
        expect(npm.command).toBe('npm');
        expect(npm.prefixArgs).toEqual([]);
      },
    );
  },
);
