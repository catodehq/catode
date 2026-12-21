import {
  mkdtemp,
  readFile,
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
  readSnapshot,
  writeSnapshot,
} from './snapshot';

describe(
  'snapshot',
  () => {
    let dir: string;

    beforeEach(async () => {
      dir = await mkdtemp(join(
        tmpdir(),
        'catode-snapshot-',
      ));
    });

    afterEach(async () => {
      await rm(
        dir,
        {
          recursive: true,
          force: true,
        },
      );
    });

    describe(
      'readSnapshot',
      () => {
        it(
          'returns null when file does not exist',
          async () => {
            const result = await readSnapshot<unknown>(join(
              dir,
              'missing.json',
            ));
            expect(result).toBeNull();
          },
        );

        it(
          'returns parsed JSON when file exists',
          async () => {
            const path = join(
              dir,
              'present.json',
            );
            await writeFile(
              path,
              JSON.stringify({
                a: 1,
                b: 'two',
              }),
            );
            const result = await readSnapshot<{ a: number;
              b: string; }>(path);
            expect(result).toEqual({
              a: 1,
              b: 'two',
            });
          },
        );

        it(
          'throws on corrupt JSON',
          async () => {
            const path = join(
              dir,
              'corrupt.json',
            );
            await writeFile(
              path,
              'not valid json {',
            );
            await expect(readSnapshot(path)).rejects.toThrow();
          },
        );
      },
    );

    describe(
      'writeSnapshot',
      () => {
        it(
          'creates parent directories that do not exist',
          async () => {
            const path = join(
              dir,
              'a',
              'b',
              'c.json',
            );
            await writeSnapshot(
              path,
              { hello: 'world' },
            );
            const content = await readFile(
              path,
              'utf8',
            );
            expect(JSON.parse(content)).toEqual({ hello: 'world' });
          },
        );

        it(
          'writes JSON-serialized value',
          async () => {
            const path = join(
              dir,
              'value.json',
            );
            await writeSnapshot(
              path,
              { nested: { count: 42 } },
            );
            const content = await readFile(
              path,
              'utf8',
            );
            expect(JSON.parse(content)).toEqual({ nested: { count: 42 } });
          },
        );

        it(
          'overwrites existing file atomically',
          async () => {
            const path = join(
              dir,
              'overwrite.json',
            );
            await writeSnapshot(
              path,
              { v: 1 },
            );
            await writeSnapshot(
              path,
              { v: 2 },
            );
            const content = await readFile(
              path,
              'utf8',
            );
            expect(JSON.parse(content)).toEqual({ v: 2 });
          },
        );

        it(
          'round-trips with readSnapshot',
          async () => {
            const path = join(
              dir,
              'roundtrip.json',
            );
            const value = {
              list: [
                1,
                2,
                3,
              ],
              flag: true,
              name: 'lock',
            };
            await writeSnapshot(
              path,
              value,
            );
            const read = await readSnapshot<typeof value>(path);
            expect(read).toEqual(value);
          },
        );
      },
    );
  },
);
