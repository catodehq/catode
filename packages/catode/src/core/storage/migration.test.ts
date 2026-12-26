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
import type { ZodType } from 'zod';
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

type Notes<F extends string> = { items: Record<string, Record<F, string>> };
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
  const { items } = state as Notes<'title'>;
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
  const { items } = state as Notes<'label'>;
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

const notesSlice = <F extends string>(
  field: F,
  schema: ZodType<Notes<F>>,
  migrations?: SliceMigration[],
): PersistentSlice<Notes<F>> => ({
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
    } = payload as {
      name: string;
      text: string;
    };
    return {
      items: {
        ...state.items,
        [name]: { [field]: text } as Record<F, string>,
      },
    };
  },
  persistent: true,
  stateSchema: schema,
  ...(migrations === undefined ? {} : { migrations }),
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

const labelledFile = JSON.stringify(
  {
    version: 2,
    state: { items: { a: { label: 'first' } } },
  },
  null,
  2,
);

const firstNote = {
  name: 'a',
  text: 'first',
};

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
      loggedErrors: () => { error: AppError;
        message: unknown; }[];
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
        loggedErrors: () => logged.mock.calls.map(([
          fields,
          message,
        ]) => ({
          error: (fields as unknown as { error: AppError }).error,
          message,
        })),
      };
    }

    async function expectSetAside(content: string): Promise<void> {
      await expect(readNotesFile('.invalid')).resolves.toBe(content);
      await expect(readNotesFile()).rejects.toMatchObject({ code: 'ENOENT' });
    }

    it(
      'migrates a version-1 file, writes version and state, and keeps the old file as .v1',
      async () => {
        await seed(titledFile);

        const {
          notes,
          loggedErrors,
        } = await start(notesSlice(
          'label',
          labelledSchema,
          [titleToLabel],
        ));

        expect(notes.get()).toEqual({ items: { a: { label: 'first' } } });
        await expect(readNotesFile()).resolves.toBe(labelledFile);
        await expect(readNotesFile('.v1')).resolves.toBe(titledFile);
        expect(loggedErrors()).toEqual([]);
      },
    );

    it(
      'runs no migration and writes no second copy on the next start',
      async () => {
        await seed(titledFile);
        await start(notesSlice(
          'label',
          labelledSchema,
          [titleToLabel],
        ));

        const migration = vi.fn(titleToLabel);
        const { notes } = await start(notesSlice(
          'label',
          labelledSchema,
          [migration],
        ));

        expect(migration).not.toHaveBeenCalled();
        expect(notes.get()).toEqual({ items: { a: { label: 'first' } } });
        await expect(readNotesFile()).resolves.toBe(labelledFile);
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
          loggedErrors,
        } = await start(notesSlice(
          'label',
          labelledSchema,
          [migration],
        ));

        expect(migration).not.toHaveBeenCalled();
        expect(notes.get()).toEqual({ items: {} });
        await expectSetAside(flatFile);
        expect(loggedErrors()).toHaveLength(1);
        expect(loggedErrors()[0]?.error.name).toBe('SnapshotVersionNewerError');
        expect(loggedErrors()[0]?.error.metadata).toMatchObject({
          slice: 'notes',
          storedVersion: 3,
          sliceVersion: 2,
        });
      },
    );

    it(
      'sets aside a version-2 file for a slice without migrations, also when its schema would accept the file',
      async () => {
        await seed(labelledFile);
        const lenientSchema = z.object({ title: z.string().optional() });
        expect(lenientSchema.safeParse(JSON.parse(labelledFile)).success).toBe(true);

        const {
          notes,
          loggedErrors,
        } = await start({
          name: 'notes',
          initialState: {},
          reducer: (state) => state,
          persistent: true,
          stateSchema: lenientSchema,
        });

        expect(notes.get()).toEqual({});
        await expectSetAside(labelledFile);
        expect(loggedErrors()).toHaveLength(1);
        expect(loggedErrors()[0]?.error.name).toBe('SnapshotVersionNewerError');
        expect(loggedErrors()[0]?.error.metadata).toMatchObject({
          storedVersion: 2,
          sliceVersion: 1,
        });
      },
    );

    it(
      'sets aside the file of a slice whose own state has exactly the keys version and state',
      async () => {
        const draftFile = JSON.stringify({
          version: 2,
          state: 'draft',
        });
        await seed(draftFile);

        const {
          notes,
          loggedErrors,
        } = await start({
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
        });

        expect(notes.get()).toEqual({
          version: 0,
          state: '',
        });
        await expectSetAside(draftFile);
        expect(loggedErrors()[0]?.error.name).toBe('SnapshotVersionNewerError');
      },
    );

    it(
      'sets aside the file when a migration throws',
      async () => {
        await seed(titledFile);
        const failure = new TypeError('items is not iterable');

        const {
          notes,
          loggedErrors,
        } = await start(flatSlice([
          titleToLabel,
          () => {
            throw failure;
          },
        ]));

        expect(notes.get()).toEqual({ labels: {} });
        await expectSetAside(titledFile);
        await expect(stateFiles()).resolves.toEqual(['notes.json.invalid']);
        expect(loggedErrors()).toHaveLength(1);
        expect(loggedErrors()[0]?.error.name).toBe('SnapshotMigrationFailedError');
        expect(loggedErrors()[0]?.error.cause).toBe(failure);
        expect(loggedErrors()[0]?.error.metadata).toMatchObject({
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
          loggedErrors,
        } = await start(notesSlice(
          'label',
          labelledSchema,
          [(state) => state],
        ));

        expect(notes.get()).toEqual({ items: {} });
        await expectSetAside(titledFile);
        expect(loggedErrors()).toHaveLength(1);
        expect(loggedErrors()[0]?.error.name).toBe('SnapshotMigrationInvalidError');
        expect(loggedErrors()[0]?.error.cause).toBeInstanceOf(z.ZodError);
        expect(loggedErrors()[0]?.error.metadata).toMatchObject({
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

        const { loggedErrors } = await start(notesSlice(
          'label',
          labelledSchema,
          [titleToLabel],
        ));

        await expectSetAside(wrongFile);
        expect(loggedErrors()[0]?.error.name).toBe('SnapshotInvalidError');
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
        const notes = harness.store.register(notesSlice(
          'label',
          labelledSchema,
          [
            () => {
              throw new TypeError('broken');
            },
          ],
        ));
        const other = harness.store.register({
          ...notesSlice(
            'title',
            titledSchema,
          ),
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
        const first = await start(notesSlice(
          'title',
          titledSchema,
        ));
        first.harness.bus.emit(
          'notes:added',
          firstNote,
        );
        await first.harness.store.flush();

        await expect(readNotesFile()).resolves.toBe(titledFile);

        const second = await start(notesSlice(
          'title',
          titledSchema,
        ));

        expect(second.notes.get()).toEqual({ items: { a: { title: 'first' } } });
        await expect(readNotesFile()).resolves.toBe(titledFile);
        await expect(stateFiles()).resolves.toEqual(['notes.json']);
      },
    );

    it(
      'starts from initialState without a file and writes version and state at the first change',
      async () => {
        const migration = vi.fn(titleToLabel);
        const {
          harness,
          notes,
        } = await start(notesSlice(
          'label',
          labelledSchema,
          [migration],
        ));

        expect(notes.get()).toEqual({ items: {} });
        expect(migration).not.toHaveBeenCalled();
        await expect(readNotesFile()).rejects.toMatchObject({ code: 'ENOENT' });

        harness.bus.emit(
          'notes:added',
          firstNote,
        );
        await harness.store.flush();

        await expect(readNotesFile()).resolves.toBe(labelledFile);
        await expect(stateFiles()).resolves.toEqual(['notes.json']);
      },
    );

    it(
      'writes the migrated state when the copy of the old file cannot be written',
      async () => {
        await seed(titledFile);
        await mkdir(notesPath('.v1'));

        const {
          harness,
          notes,
          loggedErrors,
        } = await start(notesSlice(
          'label',
          labelledSchema,
          [titleToLabel],
        ));

        expect(notes.get()).toEqual({ items: { a: { label: 'first' } } });
        await expect(readNotesFile()).resolves.toBe(labelledFile);
        expect(loggedErrors().map(({ message }) => message)).toEqual(['failed to copy snapshot before writing its migrated state']);

        harness.bus.emit(
          'notes:added',
          {
            name: 'b',
            text: 'second',
          },
        );
        await harness.store.flush();

        expect(JSON.parse(await readNotesFile())).toEqual({
          version: 2,
          state: {
            items: {
              a: { label: 'first' },
              b: { label: 'second' },
            },
          },
        });
      },
    );

    it(
      'does not accept migrations or a stateSchema on a memory slice',
      () => {
        // @ts-expect-error -- only a persistent slice takes migrations
        const withMigrations: Slice<Notes<'label'>> = {
          name: 'notes',
          initialState: { items: {} },
          reducer: (state) => state,
          migrations: [titleToLabel],
        };
        // @ts-expect-error -- only a persistent slice takes a stateSchema
        const withSchema: Slice<Notes<'label'>> = {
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
