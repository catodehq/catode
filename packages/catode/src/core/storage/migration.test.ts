import {
  mkdir,
  readdir,
  readFile,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { z } from 'zod';
import {
  createTestHarness,
  removeTestDataDir,
} from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import type { AppError } from '@/lib/errors';
import type {
  PersistentSlice,
  Slice,
  SliceHandle,
  SliceMigration,
} from './types';

type TitledNotes = { items: Record<string, { title: string }> };
type LabelledNotes = { items: Record<string, { label: string }> };
type FlatNotes = { labels: Record<string, string> };

const titledSchema = z.object({
  items: z.record(
    z.string(),
    z.object({ title: z.string() }),
  ),
});
const labelledSchema = z.object({
  items: z.record(
    z.string(),
    z.object({ label: z.string() }),
  ),
});
const flatSchema = z.object({
  labels: z.record(
    z.string(),
    z.string(),
  ),
});

const titleToLabel: SliceMigration = (state) => {
  const { items } = state as TitledNotes;
  return {
    items: Object.fromEntries(Object.entries(items).map(([
      name,
      item,
    ]) => [
      name,
      { label: item.title },
    ])),
  };
};

const itemsToLabels: SliceMigration = (state) => {
  const { items } = state as LabelledNotes;
  return {
    labels: Object.fromEntries(Object.entries(items).map(([
      name,
      item,
    ]) => [
      name,
      item.label,
    ])),
  };
};

const titledSlice = (): PersistentSlice<TitledNotes> => ({
  name: 'notes',
  initialState: { items: {} },
  reducer: (
    state,
    event,
    payload,
  ) => {
    if (event !== 'notes:added') {
      return state;
    }
    const {
      name,
      text,
    } = payload as { name: string;
      text: string; };
    return {
      items: {
        ...state.items,
        [name]: { title: text },
      },
    };
  },
  persistent: true,
  stateSchema: titledSchema,
});

const labelledSlice = (migrations: SliceMigration[] = [titleToLabel]): PersistentSlice<LabelledNotes> => ({
  name: 'notes',
  initialState: { items: {} },
  reducer: (
    state,
    event,
    payload,
  ) => {
    if (event !== 'notes:added') {
      return state;
    }
    const {
      name,
      text,
    } = payload as { name: string;
      text: string; };
    return {
      items: {
        ...state.items,
        [name]: { label: text },
      },
    };
  },
  persistent: true,
  stateSchema: labelledSchema,
  migrations,
});

const flatSlice = (migrations: SliceMigration[]): PersistentSlice<FlatNotes> => ({
  name: 'notes',
  initialState: { labels: {} },
  reducer: (state) => state,
  persistent: true,
  stateSchema: flatSchema,
  migrations,
});

const titledFile = JSON.stringify(
  { items: { a: { title: 'first' } } },
  null,
  2,
);

describe(
  'slice migrations',
  () => {
    let dataDir: string | undefined;

    afterEach(async () => {
      if (dataDir !== undefined) {
        await removeTestDataDir(dataDir);
        dataDir = undefined;
      }
    });

    const notesPath = (suffix = ''): string => join(
      dataDir ?? '',
      'state',
      `notes.json${suffix}`,
    );

    const readNotesFile = (suffix = ''): Promise<string> => readFile(
      notesPath(suffix),
      'utf8',
    );

    const stateFiles = async (): Promise<string[]> => (await readdir(join(
      dataDir ?? '',
      'state',
    ))).sort();

    async function seed(content: string): Promise<void> {
      const harness = await createTestHarness({ prefix: 'catode-migrations-' });
      ({ dataDir } = harness);
      await mkdir(
        join(
          dataDir,
          'state',
        ),
        { recursive: true },
      );
      await writeFile(
        notesPath(),
        content,
      );
    }

    async function start<S>(slice: Slice<S>): Promise<{
      harness: TestHarness;
      notes: SliceHandle<S>;
      rejections: () => AppError[];
      rejectionMessages: () => unknown[];
    }> {
      const harness = await createTestHarness(dataDir === undefined ? {} : { dataDir });
      ({ dataDir } = harness);
      const logged = vi.spyOn(
        harness.logger,
        'error',
      );
      const notes = harness.store.register(slice);
      await harness.store.rehydrate();
      return {
        harness,
        notes,
        rejections: () => logged.mock.calls.map(([fields]) => (fields as unknown as { error: AppError }).error),
        rejectionMessages: () => logged.mock.calls.map(([
          , message,
        ]) => message),
      };
    }

    async function expectSetAside(content: string): Promise<void> {
      await expect(readNotesFile('.invalid')).resolves.toBe(content);
      await expect(readNotesFile()).rejects.toMatchObject({ code: 'ENOENT' });
    }

    it(
      'migrates a version-1 file, writes the envelope and keeps the old file as .v1',
      async () => {
        await seed(titledFile);

        const {
          notes,
          rejections,
        } = await start(labelledSlice());

        expect(notes.get()).toEqual({ items: { a: { label: 'first' } } });
        expect(JSON.parse(await readNotesFile())).toEqual({
          version: 2,
          state: { items: { a: { label: 'first' } } },
        });
        await expect(readNotesFile('.v1')).resolves.toBe(titledFile);
        expect(rejections()).toEqual([]);
      },
    );

    it(
      'runs no migration and writes no second copy on the next start',
      async () => {
        await seed(titledFile);
        await start(labelledSlice());
        const migrated = await readNotesFile();

        const migration = vi.fn(titleToLabel);
        const { notes } = await start(labelledSlice([migration]));

        expect(migration).not.toHaveBeenCalled();
        expect(notes.get()).toEqual({ items: { a: { label: 'first' } } });
        await expect(readNotesFile()).resolves.toBe(migrated);
        await expect(readNotesFile('.v1')).resolves.toBe(titledFile);
        await expect(stateFiles()).resolves.toEqual([
          'notes.json',
          'notes.json.v1',
        ]);
      },
    );

    it(
      'runs every migration in order on a version-1 file',
      async () => {
        await seed(titledFile);
        const calls: string[] = [];

        const { notes } = await start(flatSlice([
          (state) => {
            calls.push('1 to 2');
            return titleToLabel(state);
          },
          (state) => {
            calls.push('2 to 3');
            return itemsToLabels(state);
          },
        ]));

        expect(calls).toEqual([
          '1 to 2',
          '2 to 3',
        ]);
        expect(notes.get()).toEqual({ labels: { a: 'first' } });
        expect(JSON.parse(await readNotesFile())).toEqual({
          version: 3,
          state: { labels: { a: 'first' } },
        });
        await expect(readNotesFile('.v1')).resolves.toBe(titledFile);
      },
    );

    it(
      'runs only the migrations above the stored version',
      async () => {
        const labelledFile = JSON.stringify({
          version: 2,
          state: { items: { a: { label: 'first' } } },
        });
        await seed(labelledFile);
        const first = vi.fn(titleToLabel);
        const second = vi.fn(itemsToLabels);

        const { notes } = await start(flatSlice([
          first,
          second,
        ]));

        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledOnce();
        expect(notes.get()).toEqual({ labels: { a: 'first' } });
        await expect(readNotesFile('.v2')).resolves.toBe(labelledFile);
        await expect(stateFiles()).resolves.toEqual([
          'notes.json',
          'notes.json.v2',
        ]);
      },
    );

    it(
      'sets aside a file whose version is higher than the slice version',
      async () => {
        const flatFile = JSON.stringify({
          version: 3,
          state: { labels: { a: 'first' } },
        });
        await seed(flatFile);
        const migration = vi.fn(titleToLabel);

        const {
          notes,
          rejections,
          rejectionMessages,
        } = await start(labelledSlice([migration]));

        expect(migration).not.toHaveBeenCalled();
        expect(notes.get()).toEqual({ items: {} });
        await expectSetAside(flatFile);
        expect(rejectionMessages()).toEqual([`snapshot rejected, using initial state: Snapshot at '${notesPath()}' is version 3 and slice 'notes' is at version 2`]);
        expect(rejections()[0]?.name).toBe('SnapshotVersionNewerError');
        expect(rejections()[0]?.metadata).toMatchObject({
          slice: 'notes',
          storedVersion: 3,
          sliceVersion: 2,
        });
      },
    );

    it(
      'names the stored version when a slice without migrations finds an envelope it cannot read as its state',
      async () => {
        const labelledFile = JSON.stringify({
          version: 2,
          state: { items: { a: { label: 'first' } } },
        });
        await seed(labelledFile);

        const {
          notes,
          rejections,
        } = await start(titledSlice());

        expect(notes.get()).toEqual({ items: {} });
        await expectSetAside(labelledFile);
        expect(rejections()[0]?.name).toBe('SnapshotVersionNewerError');
        expect(rejections()[0]?.metadata).toMatchObject({
          storedVersion: 2,
          sliceVersion: 1,
        });
        expect(rejections()[0]?.cause).toBeInstanceOf(z.ZodError);
      },
    );

    it(
      'sets aside the file when a migration throws',
      async () => {
        await seed(titledFile);
        const failure = new TypeError('items is not iterable');

        const {
          notes,
          rejections,
        } = await start(flatSlice([
          titleToLabel,
          () => {
            throw failure;
          },
        ]));

        expect(notes.get()).toEqual({ labels: {} });
        await expectSetAside(titledFile);
        await expect(stateFiles()).resolves.toEqual(['notes.json.invalid']);
        expect(rejections()).toHaveLength(1);
        expect(rejections()[0]?.name).toBe('SnapshotMigrationFailedError');
        expect(rejections()[0]?.cause).toBe(failure);
        expect(rejections()[0]?.metadata).toMatchObject({
          slice: 'notes',
          storedVersion: 1,
          fromVersion: 2,
        });
      },
    );

    it(
      'sets aside the file when the migrated state does not match the schema',
      async () => {
        await seed(titledFile);

        const {
          notes,
          rejections,
        } = await start(labelledSlice([(state) => state]));

        expect(notes.get()).toEqual({ items: {} });
        await expectSetAside(titledFile);
        expect(rejections()).toHaveLength(1);
        expect(rejections()[0]?.name).toBe('SnapshotMigrationInvalidError');
        expect(rejections()[0]?.cause).toBeInstanceOf(z.ZodError);
        expect(rejections()[0]?.metadata).toMatchObject({
          slice: 'notes',
          storedVersion: 1,
          sliceVersion: 2,
        });
      },
    );

    it(
      'reports a current-version file that does not match the schema as an invalid snapshot',
      async () => {
        const wrongFile = JSON.stringify({
          version: 2,
          state: { items: { a: { title: 'first' } } },
        });
        await seed(wrongFile);

        const { rejections } = await start(labelledSlice());

        await expectSetAside(wrongFile);
        expect(rejections()[0]?.name).toBe('SnapshotInvalidError');
      },
    );

    it(
      'leaves other slices as they are when one migration fails',
      async () => {
        await seed(titledFile);
        const harness = await createTestHarness({ dataDir: dataDir ?? '' });
        await writeFile(
          join(
            harness.dataDir,
            'state',
            'other.json',
          ),
          titledFile,
        );
        const notes = harness.store.register(labelledSlice([
          () => {
            throw new TypeError('broken');
          },
        ]));
        const other = harness.store.register({
          ...titledSlice(),
          name: 'other',
        });

        await harness.store.rehydrate();

        expect(notes.get()).toEqual({ items: {} });
        expect(other.get()).toEqual({ items: { a: { title: 'first' } } });
      },
    );

    it(
      'writes and reads a slice without migrations as the state itself',
      async () => {
        const first = await start(titledSlice());
        first.harness.bus.emit(
          'notes:added',
          {
            name: 'a',
            text: 'first',
          },
        );
        await first.harness.store.flush();

        await expect(readNotesFile()).resolves.toBe(titledFile);

        const second = await start(titledSlice());

        expect(second.notes.get()).toEqual({ items: { a: { title: 'first' } } });
        await expect(readNotesFile()).resolves.toBe(titledFile);
        await expect(stateFiles()).resolves.toEqual(['notes.json']);
      },
    );

    it(
      'starts from initialState without a file and writes the envelope at the first change',
      async () => {
        const migration = vi.fn(titleToLabel);
        const {
          harness,
          notes,
        } = await start(labelledSlice([migration]));

        expect(notes.get()).toEqual({ items: {} });
        expect(migration).not.toHaveBeenCalled();
        await expect(readNotesFile()).rejects.toMatchObject({ code: 'ENOENT' });

        harness.bus.emit(
          'notes:added',
          {
            name: 'a',
            text: 'first',
          },
        );
        await harness.store.flush();

        await expect(readNotesFile()).resolves.toBe(JSON.stringify(
          {
            version: 2,
            state: { items: { a: { label: 'first' } } },
          },
          null,
          2,
        ));
        await expect(stateFiles()).resolves.toEqual(['notes.json']);
      },
    );

    it(
      'reads a version-1 state that only resembles an envelope as an envelope once the slice has migrations',
      async () => {
        await seed(JSON.stringify({
          version: 2,
          state: 'draft',
        }));
        const migration = vi.fn((state: unknown) => state);

        const { rejections } = await start({
          name: 'notes',
          initialState: {
            version: 0,
            state: '',
          },
          reducer: (state) => state,
          persistent: true,
          stateSchema: z.object({
            version: z.number(),
            state: z.string(),
          }),
          migrations: [migration],
        });

        expect(migration).not.toHaveBeenCalled();
        expect(rejections()[0]?.name).toBe('SnapshotInvalidError');
      },
    );

    it(
      'does not replace the file while its copy cannot be written',
      async () => {
        await seed(titledFile);
        await mkdir(notesPath('.v1'));

        const {
          harness,
          notes,
        } = await start(labelledSlice());

        expect(notes.get()).toEqual({ items: { a: { label: 'first' } } });
        await expect(readNotesFile()).resolves.toBe(titledFile);

        harness.bus.emit(
          'notes:added',
          {
            name: 'b',
            text: 'second',
          },
        );
        await expect(harness.store.flush()).rejects.toMatchObject({ code: 'EISDIR' });

        await expect(readNotesFile()).resolves.toBe(titledFile);
      },
    );

    it(
      'rejects migrations that are not an array of functions',
      async () => {
        const harness = await createTestHarness();
        ({ dataDir } = harness);
        const invalid = [
          { 0: titleToLabel },
          [
            titleToLabel,
            'label',
          ],
        ];

        for (const migrations of invalid) {
          expect(() => harness.store.register({
            ...labelledSlice(),
            migrations: migrations as SliceMigration[],
          })).toThrow(expect.objectContaining({
            name: 'SliceMigrationsInvalidError',
            metadata: { slice: 'notes' },
          }));
        }
      },
    );

    it(
      'does not accept migrations or a stateSchema on a memory slice',
      () => {
        // @ts-expect-error -- only a persistent slice takes migrations
        const withMigrations: Slice<LabelledNotes> = {
          name: 'notes',
          initialState: { items: {} },
          reducer: (state) => state,
          migrations: [titleToLabel],
        };
        // @ts-expect-error -- only a persistent slice takes a stateSchema
        const withSchema: Slice<LabelledNotes> = {
          name: 'notes',
          initialState: { items: {} },
          reducer: (state) => state,
          stateSchema: labelledSchema,
        };

        expect(withMigrations.persistent).toBeUndefined();
        expect(withSchema.persistent).toBeUndefined();
      },
    );
  },
);
