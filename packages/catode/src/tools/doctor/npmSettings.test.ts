import {
  chmod,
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
import { npmSettingsChecks } from './npmSettings';

describe(
  'npmSettingsChecks',
  () => {
    let home: string;
    let installationNpmrc: string;
    let accountNpmrc: string;

    beforeEach(async () => {
      home = await mkdtemp(join(
        tmpdir(),
        'catode-npm-settings-',
      ));
      installationNpmrc = join(
        home,
        'npmrc',
      );
      accountNpmrc = join(
        home,
        'account-npmrc',
      );
    });

    afterEach(async () => {
      await rm(
        home,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'reports nothing when neither the installation nor the account has a settings file',
      async () => {
        expect(await npmSettingsChecks(
          home,
          accountNpmrc,
        )).toEqual([]);
      },
    );

    it(
      'says that the account\'s file is not read when only that one exists',
      async () => {
        await writeFile(
          accountNpmrc,
          'registry=https://npm.example.com/\n',
        );

        expect(await npmSettingsChecks(
          home,
          accountNpmrc,
        )).toEqual([
          {
            name: 'npm-settings',
            status: 'info',
            message: `${accountNpmrc} is not read by this installation. Its npm settings go in ${installationNpmrc}`,
          },
        ]);
      },
    );

    it(
      'names the installation\'s file when only its owner can read it, also when the account has one',
      async () => {
        await writeFile(
          accountNpmrc,
          '',
        );
        await writeFile(
          installationNpmrc,
          '',
        );
        await chmod(
          installationNpmrc,
          0o600,
        );

        expect(await npmSettingsChecks(
          home,
          accountNpmrc,
        )).toEqual([
          {
            name: 'npm-settings',
            status: 'pass',
            message: `npm reads its settings from ${installationNpmrc}`,
          },
        ]);
      },
    );

    it.each([
      0o640,
      0o604,
      0o644,
    ])(
      'warns when the installation\'s file has mode %o',
      async (mode) => {
        await writeFile(
          installationNpmrc,
          '',
        );
        await chmod(
          installationNpmrc,
          mode,
        );

        const [check] = await npmSettingsChecks(
          home,
          accountNpmrc,
        );
        expect(check?.status).toBe('warn');
        expect(check?.message).toContain(`chmod 600 ${installationNpmrc}`);
      },
    );
  },
);
