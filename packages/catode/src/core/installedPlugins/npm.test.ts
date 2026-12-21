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
