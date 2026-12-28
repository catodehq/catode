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
  appPrefix,
  installedAppRoot,
} from '@/core/installation';
import {
  isRangeAround,
  refreshServiceDependencies,
} from './serviceDependencies';
import type { RunNpm } from './serviceDependencies';

describe(
  'isRangeAround',
  () => {
    it.each([
      '^0.5.0',
      '~0.5.1',
      '>=0.5.0 <0.6.0',
      '*',
    ])(
      'is true for %s',
      (recorded) => {
        expect(isRangeAround(
          recorded,
          '0.5.1',
        )).toBe(true);
      },
    );

    it.each([
      '0.5.1',
      'file:../catode-catode-0.5.1.tgz',
      'github:catodehq/catode',
      undefined,
    ])(
      'is false for %s',
      (recorded) => {
        expect(isRangeAround(
          recorded,
          '0.5.1',
        )).toBe(false);
      },
    );
  },
);

describe(
  'refreshServiceDependencies',
  () => {
    let home: string;
    let calls: string[][];

    const writeLockfile = (content: string): Promise<void> => writeFile(
      join(
        appPrefix(home),
        'package-lock.json',
      ),
      content,
    );

    const install = async (recorded: string): Promise<void> => {
      await mkdir(
        installedAppRoot(home),
        { recursive: true },
      );
      await writeFile(
        join(
          appPrefix(home),
          'package.json',
        ),
        JSON.stringify({ dependencies: { '@catode/catode': recorded } }),
      );
      await writeFile(
        join(
          installedAppRoot(home),
          'package.json',
        ),
        JSON.stringify({
          name: '@catode/catode',
          version: '0.5.1',
        }),
      );
      await writeLockfile('fast-copy 4.0.3');
    };

    const npmThat = (onUpdate: () => Promise<void>): RunNpm => async (
      prefix,
      args,
    ) => {
      expect(prefix).toBe(appPrefix(home));
      calls.push(args);
      if (args[0] === 'update') {
        await onUpdate();
      }
    };

    beforeEach(async () => {
      home = await mkdtemp(join(
        tmpdir(),
        'catode-dependencies-',
      ));
      calls = [];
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
      'runs npm update and says that a package changed when the lockfile did',
      async () => {
        await install('0.5.1');

        const changed = await refreshServiceDependencies(
          home,
          npmThat(() => writeLockfile('fast-copy 4.3.6')),
        );

        expect(changed).toBe(true);
        expect(calls).toEqual([
          [
            'update',
            '--omit=dev',
          ],
        ]);
      },
    );

    it(
      'says that nothing changed when npm update left the lockfile as it was',
      async () => {
        await install('0.5.1');

        const changed = await refreshServiceDependencies(
          home,
          npmThat(() => Promise.resolve()),
        );

        expect(changed).toBe(false);
      },
    );

    it(
      'records the installed version of the service before the update when a range is recorded for it',
      async () => {
        await install('^0.5.0');

        await refreshServiceDependencies(
          home,
          npmThat(() => Promise.resolve()),
        );

        expect(calls).toEqual([
          [
            'install',
            '@catode/catode@0.5.1',
            '--save-exact',
            '--omit=dev',
          ],
          [
            'update',
            '--omit=dev',
          ],
        ]);
      },
    );

    it(
      'leaves a service installed from a file as it is recorded',
      async () => {
        await install('file:../catode-catode-0.5.1.tgz');

        await refreshServiceDependencies(
          home,
          npmThat(() => Promise.resolve()),
        );

        expect(calls.map((args) => args[0])).toEqual(['update']);
      },
    );

    it(
      'rejects when npm fails',
      async () => {
        await install('0.5.1');

        await expect(refreshServiceDependencies(
          home,
          () => Promise.reject(new Error('npm update exited with code 1')),
        )).rejects.toThrow('npm update exited with code 1');
      },
    );
  },
);
