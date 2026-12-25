import {
  access,
  mkdir,
  readFile,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { PluginManager } from '@/core/plugin';
import type { DeepReadonly } from '@/core/storage';
import {
  createTestHarness,
  removeTestDataDir,
} from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { screenshotsPlugin } from './screenshotsPlugin';
import type {
  ScreenshotEntry,
  ScreenshotsState,
} from './types';

const setup = async (): Promise<{
  harness: TestHarness;
  manager: PluginManager;
}> => {
  const harness = await createTestHarness({ prefix: 'catode-screenshots-' });
  const manager = new PluginManager(harness.managerContext);
  manager.register({ name: 'renderer-bridge' });
  manager.register(screenshotsPlugin);
  await manager.startAll();
  return {
    harness,
    manager,
  };
};

const getScreenshots = (harness: TestHarness): DeepReadonly<ScreenshotsState> =>
  harness.store.slice<ScreenshotsState>('screenshots').get();

const fileExists = async (path: string): Promise<boolean> => {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
};

const TINY_PNG_BUFFER = Buffer.from(
  // 1x1 transparent PNG
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

const waitForSaved = (harness: TestHarness): Promise<void> =>
  new Promise<void>((resolve) => {
    const handler = (): void => {
      harness.bus.off(
        'screenshots:saved',
        handler,
      );
      resolve();
    };
    harness.bus.on(
      'screenshots:saved',
      handler,
    );
  });

describe(
  'ScreenshotsPlugin',
  () => {
    let dataDir: string;

    beforeEach(() => {
      dataDir = '';
    });

    afterEach(async () => {
      vi.useRealTimers();
      if (dataDir) {
        await removeTestDataDir(dataDir);
      }
    });

    describe(
      'onStart → scan disk',
      () => {
        it(
          'populates the slice from existing files in <dataDir>/screenshots/',
          async () => {
            const harnessForDir = await createTestHarness({ prefix: 'catode-screenshots-' });
            dataDir = harnessForDir.dataDir;
            await harnessForDir.cleanup();

            const stems = [
              '2026-01-01T10-00-00-000Z',
              '2026-01-02T10-00-00-000Z',
              '2026-01-03T10-00-00-000Z',
            ];
            const rendererDir = join(
              dataDir,
              'screenshots',
              'kitchen-tv',
            );
            await mkdir(
              rendererDir,
              { recursive: true },
            );
            for (const stem of stems) {
              await writeFile(
                join(
                  rendererDir,
                  `${stem}.png`,
                ),
                TINY_PNG_BUFFER,
              );
              await writeFile(
                join(
                  rendererDir,
                  `${stem}.thumb.png`,
                ),
                TINY_PNG_BUFFER,
              );
            }

            const harness = await createTestHarness({
              prefix: 'catode-screenshots-',
              dataDir,
            });
            const manager = new PluginManager(harness.managerContext);
            manager.register({ name: 'renderer-bridge' });
            manager.register(screenshotsPlugin);
            await manager.startAll();

            const entries = getScreenshots(harness)['kitchen-tv']!;
            expect(entries).toHaveLength(3);
            expect(entries[0]!.takenAt).toBe('2026-01-03T10:00:00.000Z');
            expect(entries[2]!.takenAt).toBe('2026-01-01T10:00:00.000Z');
            expect(entries[0]!.width).toBe(1);
            expect(entries[0]!.height).toBe(1);
            expect(entries[0]!.bytes).toBe(TINY_PNG_BUFFER.byteLength);
            expect(entries[0]!.latest).toBe(true);
            expect(entries[1]!.latest).toBe(false);
            expect(entries[2]!.latest).toBe(false);
          },
        );

        it(
          'no-ops cleanly when <dataDir>/screenshots/ does not exist',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            expect(getScreenshots(harness)).toEqual({});
          },
        );

        it(
          'skips directories that do not match the renderer-name schema',
          async () => {
            const harnessForDir = await createTestHarness({ prefix: 'catode-screenshots-' });
            dataDir = harnessForDir.dataDir;
            await harnessForDir.cleanup();

            const stem = '2026-01-01T10-00-00-000Z';
            await mkdir(
              join(
                dataDir,
                'screenshots',
                'main',
              ),
              { recursive: true },
            );
            await writeFile(
              join(
                dataDir,
                'screenshots',
                'main',
                `${stem}.png`,
              ),
              TINY_PNG_BUFFER,
            );
            await mkdir(
              join(
                dataDir,
                'screenshots',
                '..weird',
              ),
              { recursive: true },
            );
            await writeFile(
              join(
                dataDir,
                'screenshots',
                '..weird',
                `${stem}.png`,
              ),
              TINY_PNG_BUFFER,
            );

            const harness = await createTestHarness({
              prefix: 'catode-screenshots-',
              dataDir,
            });
            const manager = new PluginManager(harness.managerContext);
            manager.register({ name: 'renderer-bridge' });
            manager.register(screenshotsPlugin);
            await manager.startAll();

            const state = getScreenshots(harness);
            expect(state.main).toHaveLength(1);
            expect(state['..weird']).toBeUndefined();
          },
        );
      },
    );

    describe(
      'screenshots:capture',
      () => {
        it(
          'emits screenshots:requested and returns synchronously',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            const requestedHandler = vi.fn();
            harness.bus.on(
              'screenshots:requested',
              requestedHandler,
            );

            await harness.commands.execute({ 'screenshots:capture': {} });

            expect(requestedHandler).toHaveBeenCalledTimes(1);
          },
        );
      },
    );

    describe(
      'screenshots:received → persist',
      () => {
        it(
          'writes PNG + thumbnail to disk and updates the slice',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            const saved = waitForSaved(harness);
            harness.bus.emit(
              'screenshots:received',
              {
                renderer: 'kitchen-tv',
                png: TINY_PNG_BUFFER.toString('base64'),
              },
            );
            await saved;

            const state = getScreenshots(harness);
            expect(state['kitchen-tv']).toHaveLength(1);
            const entry = state['kitchen-tv']?.[0];
            expect(entry).toBeDefined();
            expect(entry?.renderer).toBe('kitchen-tv');
            expect(entry?.width).toBe(1);
            expect(entry?.height).toBe(1);
            expect(entry?.bytes).toBe(TINY_PNG_BUFFER.byteLength);

            expect(await fileExists(entry!.path)).toBe(true);
            expect(await fileExists(entry!.thumbPath)).toBe(true);

            const thumb = await sharp(await readFile(entry!.thumbPath)).metadata();
            expect(thumb.format).toBe('png');
          },
        );

        it(
          'files screenshots under <dataDir>/screenshots/<renderer>/',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            const saved = waitForSaved(harness);
            harness.bus.emit(
              'screenshots:received',
              {
                renderer: 'main',
                png: TINY_PNG_BUFFER.toString('base64'),
              },
            );
            await saved;

            const entry = getScreenshots(harness).main?.[0];
            expect(entry?.path.startsWith(join(
              harness.dataDir,
              'screenshots',
              'main',
            ))).toBe(true);
          },
        );

        it(
          'rejects path-traversal renderer names without crashing',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            harness.bus.emit(
              'screenshots:received',
              {
                renderer: '../escape',
                png: TINY_PNG_BUFFER.toString('base64'),
              },
            );
            await new Promise((r) => setTimeout(
              r,
              50,
            ));

            const state = getScreenshots(harness);
            expect(Object.keys(state)).toHaveLength(0);
          },
        );

        it(
          'prepends new entries (newest-first ordering)',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            for (let i = 0; i < 3; i++) {
              const saved = waitForSaved(harness);
              harness.bus.emit(
                'screenshots:received',
                {
                  renderer: 'main',
                  png: TINY_PNG_BUFFER.toString('base64'),
                },
              );
              await saved;
              await new Promise((r) => setTimeout(
                r,
                5,
              ));
            }

            const entries = getScreenshots(harness).main!;
            expect(entries).toHaveLength(3);
            const ts0 = new Date(entries[0]!.takenAt).getTime();
            const ts1 = new Date(entries[1]!.takenAt).getTime();
            const ts2 = new Date(entries[2]!.takenAt).getTime();
            expect(ts0).toBeGreaterThanOrEqual(ts1);
            expect(ts1).toBeGreaterThanOrEqual(ts2);
          },
        );

        it(
          'flags exactly one entry per renderer as latest (newest)',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            for (let i = 0; i < 3; i++) {
              const saved = waitForSaved(harness);
              harness.bus.emit(
                'screenshots:received',
                {
                  renderer: 'main',
                  png: TINY_PNG_BUFFER.toString('base64'),
                },
              );
              await saved;
              await new Promise((r) => setTimeout(
                r,
                5,
              ));
            }

            const entries = getScreenshots(harness).main!;
            expect(entries[0]!.latest).toBe(true);
            expect(entries[1]!.latest).toBe(false);
            expect(entries[2]!.latest).toBe(false);
          },
        );
      },
    );

    describe(
      'queries',
      () => {
        const entry = (
          renderer: string,
          id: string,
          latest: boolean,
        ): ScreenshotEntry => ({
          id,
          renderer,
          takenAt: '2026-12-25T04:37:39.176Z',
          path: `/data/screenshots/${renderer}/${id}.png`,
          thumbPath: `/data/screenshots/${renderer}/${id}.thumb.png`,
          width: 1920,
          height: 1080,
          bytes: 1234,
          latest,
        });

        const seeded = async (): Promise<TestHarness> => {
          const { harness } = await setup();
          dataDir = harness.dataDir;
          harness.bus.emit(
            'screenshots:loaded',
            {
              byRenderer: {
                main: [
                  entry(
                    'main',
                    'main-new',
                    true,
                  ),
                  entry(
                    'main',
                    'main-old',
                    false,
                  ),
                ],
                kitchen: [
                  entry(
                    'kitchen',
                    'kitchen-new',
                    true,
                  ),
                ],
              },
            },
          );
          return harness;
        };

        it(
          'screenshots:list returns every entry of every renderer',
          async () => {
            const harness = await seeded();
            expect(harness.queries.read('screenshots:list').map((item) => item.id)).toEqual([
              'main-new',
              'main-old',
              'kitchen-new',
            ]);
          },
        );

        it(
          'screenshots:latest-per-renderer returns the newest entry of every renderer',
          async () => {
            const harness = await seeded();
            expect(harness.queries.read('screenshots:latest-per-renderer').map((item) => item.id)).toEqual([
              'main-new',
              'kitchen-new',
            ]);
          },
        );

        it(
          'screenshots:get returns the entry with that id, or nothing',
          async () => {
            const harness = await seeded();
            expect(harness.queries.read(
              'screenshots:get',
              { id: 'main-old' },
            )?.renderer).toBe('main');
            expect(harness.queries.read(
              'screenshots:get',
              { id: 'nope' },
            )).toBeUndefined();
          },
        );

        it(
          'screenshots:latest returns the newest entry of the renderer, main unless named',
          async () => {
            const harness = await seeded();
            expect(harness.queries.read('screenshots:latest')?.id).toBe('main-new');
            expect(harness.queries.read(
              'screenshots:latest',
              { renderer: 'kitchen' },
            )?.id).toBe('kitchen-new');
            expect(harness.queries.read(
              'screenshots:latest',
              { renderer: 'hallway' },
            )).toBeUndefined();
          },
        );

        it(
          'screenshots:get does not compile without its id',
          async () => {
            const harness = await seeded();
            // @ts-expect-error -- `id` is required
            expect(() => harness.queries.read('screenshots:get')).toThrow(/Invalid args for query 'screenshots:get': id: /);
          },
        );

        it(
          'screenshots:latest refuses a renderer name that is not one',
          async () => {
            const harness = await seeded();
            expect(() => harness.queries.read(
              'screenshots:latest',
              { renderer: '../etc' },
            )).toThrow(/Invalid args for query 'screenshots:latest': renderer: /);
          },
        );
      },
    );

    describe(
      'screenshots:cleanup',
      () => {
        const seedEntries = async (
          harness: TestHarness,
          renderer: string,
          ageMsListNewestFirst: number[],
        ): Promise<void> => {
          const now = Date.now();
          const oldestFirst = [...ageMsListNewestFirst].reverse();
          for (const ageMs of oldestFirst) {
            const saved = waitForSaved(harness);
            harness.bus.emit(
              'screenshots:received',
              {
                renderer,
                png: TINY_PNG_BUFFER.toString('base64'),
              },
            );
            await saved;
            const state = harness.store.slice<ScreenshotsState>('screenshots').get();
            const current = state[renderer] ?? [];
            const head = current[0];
            if (head !== undefined) {
              const rewritten = [
                {
                  ...head,
                  takenAt: new Date(now - ageMs).toISOString(),
                },
                ...current.slice(1),
              ];
              harness.bus.emit(
                'screenshots:pruned',
                {
                  renderer,
                  kept: rewritten,
                },
              );
            }
          }
        };

        it(
          'with keepLast only: keeps the newest N',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await seedEntries(
              harness,
              'main',
              [
                3_000,
                2_000,
                1_000,
              ],
            );
            // Files for the entries that are about to be dropped need to
            // exist for the unlink-best-effort path to be exercised.
            const before = getScreenshots(harness).main!;
            expect(before).toHaveLength(3);

            await harness.commands.execute({
              'screenshots:cleanup': { keepLast: 1 },
            });

            const after = getScreenshots(harness).main!;
            expect(after).toHaveLength(1);
            expect(after[0]!.id).toBe(before[0]!.id);
            expect(after[0]!.latest).toBe(true);
            expect(await fileExists(before[1]!.path)).toBe(false);
            expect(await fileExists(before[1]!.thumbPath)).toBe(false);
            expect(await fileExists(before[2]!.path)).toBe(false);
            expect(await fileExists(after[0]!.path)).toBe(true);
          },
        );

        it(
          'with keepFor only: keeps entries within the duration',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await seedEntries(
              harness,
              'main',
              [
                30 * 60 * 1000,
                2 * 60 * 60 * 1000,
                3 * 60 * 60 * 1000,
              ],
            );

            await harness.commands.execute({
              'screenshots:cleanup': { keepFor: '1h' },
            });

            const after = getScreenshots(harness).main!;
            expect(after).toHaveLength(1);
          },
        );

        it(
          'with both: OR-keep — survives if EITHER criterion holds',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await seedEntries(
              harness,
              'main',
              [
                10_000,
                2 * 60 * 60 * 1000,
                4 * 60 * 60 * 1000,
              ],
            );

            await harness.commands.execute({
              'screenshots:cleanup': {
                keepLast: 2,
                keepFor: '1h',
              },
            });

            const after = getScreenshots(harness).main!;
            expect(after).toHaveLength(2);
          },
        );

        it(
          'restricts to a single renderer when `renderer` is given',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await seedEntries(
              harness,
              'main',
              [
                1_000,
                2_000,
              ],
            );
            await seedEntries(
              harness,
              'kitchen',
              [
                1_000,
                2_000,
              ],
            );

            await harness.commands.execute({
              'screenshots:cleanup': {
                renderer: 'kitchen',
                keepLast: 1,
              },
            });

            expect(getScreenshots(harness).main).toHaveLength(2);
            expect(getScreenshots(harness).kitchen).toHaveLength(1);
          },
        );

        it(
          'drops the renderer key entirely when nothing survives',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await seedEntries(
              harness,
              'main',
              [
                4 * 60 * 60 * 1000,
                5 * 60 * 60 * 1000,
              ],
            );

            await harness.commands.execute({
              'screenshots:cleanup': { keepFor: '1h' },
            });

            expect(getScreenshots(harness).main).toBeUndefined();
          },
        );

        it(
          'rejects when neither keepLast nor keepFor is given',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await expect(harness.commands.execute({ 'screenshots:cleanup': {} })).rejects.toThrow();
          },
        );
      },
    );
  },
);
