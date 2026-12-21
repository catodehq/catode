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
import { updateInstallation } from './UpdateTool';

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
