import { rm } from 'node:fs/promises';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { PluginManager } from '@/core/plugin';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { layoutsPlugin } from './layoutsPlugin';
import type { LayoutsState } from './types';

const FULL_AREA = {
  x: 0,
  y: 0,
  width: 100,
  height: 100,
};

async function startHarness(dataDir?: string): Promise<TestHarness> {
  const harness = await createTestHarness({
    prefix: 'catode-layouts-',
    ...(dataDir === undefined ? {} : { dataDir }),
  });
  const manager = new PluginManager(harness.managerContext);
  manager.register(layoutsPlugin);
  await manager.setupAll();
  await harness.store.rehydrate();
  await manager.startAll();
  return harness;
}

function layouts(harness: TestHarness): LayoutsState {
  return harness.store.slice<LayoutsState>('layouts').get();
}

describe(
  'LayoutsPlugin',
  () => {
    let dataDir: string;

    beforeEach(() => {
      dataDir = '';
    });

    afterEach(async () => {
      if (dataDir) {
        await rm(
          dataDir,
          {
            recursive: true,
            force: true,
          },
        );
      }
    });

    it(
      'seeds a full-viewport main layout on first boot',
      async () => {
        const harness = await startHarness();
        dataDir = harness.dataDir;

        expect(layouts(harness)).toEqual({
          main: {
            name: 'main',
            visible: true,
            order: 0,
            areas: {
              main: {
                ...FULL_AREA,
                screen: 'main',
              },
            },
          },
        });
      },
    );

    it(
      'creates a layout with explicit fields',
      async () => {
        const harness = await startHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'layouts:create': {
            name: 'split',
            visible: false,
            order: 5,
            areas: {
              left: {
                x: 0,
                y: 0,
                width: 50,
                height: 100,
                screen: 'news',
              },
              right: {
                x: 50,
                y: 0,
                width: 50,
                height: 100,
                screen: 'weather',
              },
            },
          },
        });

        expect(layouts(harness).split).toEqual({
          name: 'split',
          visible: false,
          order: 5,
          areas: {
            left: {
              x: 0,
              y: 0,
              width: 50,
              height: 100,
              screen: 'news',
            },
            right: {
              x: 50,
              y: 0,
              width: 50,
              height: 100,
              screen: 'weather',
            },
          },
        });
      },
    );

    it(
      'applies defaults: visible=true, order=0, areas={}, area screen=area key',
      async () => {
        const harness = await startHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({ 'layouts:create': { name: 'empty' } });
        expect(layouts(harness).empty).toEqual({
          name: 'empty',
          visible: true,
          order: 0,
          areas: {},
        });

        await harness.commands.execute({
          'layouts:create': {
            name: 'badge',
            areas: {
              corner: {
                x: 80,
                y: 80,
                width: 15,
                height: 15,
              },
            },
          },
        });
        expect(layouts(harness).badge?.areas.corner?.screen).toBe('corner');
      },
    );

    it(
      'rejects duplicate names',
      async () => {
        const harness = await startHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({ 'layouts:create': { name: 'split' } });
        await expect(harness.commands.execute({ 'layouts:create': { name: 'split' } })).rejects.toThrow(/already exists/);
      },
    );

    it(
      'rejects out-of-range geometry and invalid area keys',
      async () => {
        const harness = await startHarness();
        dataDir = harness.dataDir;

        await expect(harness.commands.execute({
          'layouts:create': {
            name: 'a',
            areas: {
              bad: {
                ...FULL_AREA,
                x: -1,
              },
            },
          },
        })).rejects.toThrow(/Invalid args/);

        await expect(harness.commands.execute({
          'layouts:create': {
            name: 'a',
            areas: {
              bad: {
                ...FULL_AREA,
                width: 0,
              },
            },
          },
        })).rejects.toThrow(/Invalid args/);

        await expect(harness.commands.execute({
          'layouts:create': {
            name: 'a',
            areas: {
              bad: {
                ...FULL_AREA,
                height: 101,
              },
            },
          },
        })).rejects.toThrow(/Invalid args/);

        await expect(harness.commands.execute({
          'layouts:create': {
            name: 'a',
            areas: { 'bad name': FULL_AREA },
          },
        })).rejects.toThrow(/Invalid args/);
        expect(layouts(harness).a).toBeUndefined();
      },
    );

    it(
      'update merges scalar fields and replaces the areas record',
      async () => {
        const harness = await startHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'layouts:create': {
            name: 'split',
            areas: {
              left: {
                ...FULL_AREA,
                width: 50,
              },
              right: {
                ...FULL_AREA,
                x: 50,
                width: 50,
              },
            },
          },
        });

        await harness.commands.execute({
          'layouts:update': {
            name: 'split',
            patch: { order: 3 },
          },
        });
        expect(layouts(harness).split?.order).toBe(3);
        expect(Object.keys(layouts(harness).split?.areas ?? {})).toEqual([
          'left',
          'right',
        ]);

        await harness.commands.execute({
          'layouts:update': {
            name: 'split',
            patch: { areas: { only: FULL_AREA } },
          },
        });
        expect(layouts(harness).split).toEqual({
          name: 'split',
          visible: true,
          order: 3,
          areas: {
            only: {
              ...FULL_AREA,
              screen: 'only',
            },
          },
        });
      },
    );

    it(
      'rejects every mutation of an unknown layout',
      async () => {
        const harness = await startHarness();
        dataDir = harness.dataDir;

        await expect(harness.commands.execute({
          'layouts:update': {
            name: 'ghost',
            patch: { order: 1 },
          },
        })).rejects.toThrow(/not found/);
        await expect(harness.commands.execute({ 'layouts:delete': { name: 'ghost' } })).rejects.toThrow(/not found/);
        await expect(harness.commands.execute({ 'layouts:show': { name: 'ghost' } })).rejects.toThrow(/not found/);
        await expect(harness.commands.execute({ 'layouts:hide': { name: 'ghost' } })).rejects.toThrow(/not found/);
        await expect(harness.commands.execute({
          'layouts:set-area': {
            layout: 'ghost',
            area: 'a',
            ...FULL_AREA,
          },
        })).rejects.toThrow(/not found/);
        await expect(harness.commands.execute({
          'layouts:delete-area': {
            layout: 'ghost',
            area: 'a',
          },
        })).rejects.toThrow(/not found/);
      },
    );

    it(
      'show/hide flip visibility and no-op without an event when already in the target state',
      async () => {
        const harness = await startHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'layouts:create': {
            name: 'badge',
            visible: false,
          },
        });

        const observed = vi.fn();
        harness.bus.on(
          'layouts:updated',
          observed,
        );

        await harness.commands.execute({ 'layouts:hide': { name: 'badge' } });
        expect(observed).not.toHaveBeenCalled();

        await harness.commands.execute({ 'layouts:show': { name: 'badge' } });
        expect(layouts(harness).badge?.visible).toBe(true);
        expect(observed).toHaveBeenCalledOnce();

        await harness.commands.execute({ 'layouts:show': { name: 'badge' } });
        expect(observed).toHaveBeenCalledOnce();

        await harness.commands.execute({ 'layouts:hide': { name: 'badge' } });
        expect(layouts(harness).badge?.visible).toBe(false);
        expect(observed).toHaveBeenCalledTimes(2);
      },
    );

    it(
      'set-area upserts one area and leaves siblings untouched',
      async () => {
        const harness = await startHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'layouts:create': {
            name: 'split',
            areas: {
              left: {
                ...FULL_AREA,
                width: 50,
              },
            },
          },
        });

        await harness.commands.execute({
          'layouts:set-area': {
            layout: 'split',
            area: 'right',
            x: 50,
            y: 0,
            width: 50,
            height: 100,
          },
        });
        expect(layouts(harness).split?.areas).toEqual({
          left: {
            ...FULL_AREA,
            width: 50,
            screen: 'left',
          },
          right: {
            x: 50,
            y: 0,
            width: 50,
            height: 100,
            screen: 'right',
          },
        });

        await harness.commands.execute({
          'layouts:set-area': {
            layout: 'split',
            area: 'left',
            ...FULL_AREA,
            width: 30,
            screen: 'news',
          },
        });
        expect(layouts(harness).split?.areas.left).toEqual({
          ...FULL_AREA,
          width: 30,
          screen: 'news',
        });
        expect(layouts(harness).split?.areas.right?.screen).toBe('right');
      },
    );

    it(
      'delete-area removes one area and rejects unknown areas',
      async () => {
        const harness = await startHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'layouts:create': {
            name: 'split',
            areas: {
              left: FULL_AREA,
              right: FULL_AREA,
            },
          },
        });

        await harness.commands.execute({
          'layouts:delete-area': {
            layout: 'split',
            area: 'left',
          },
        });
        expect(Object.keys(layouts(harness).split?.areas ?? {})).toEqual(['right']);

        await expect(harness.commands.execute({
          'layouts:delete-area': {
            layout: 'split',
            area: 'left',
          },
        })).rejects.toThrow(/Area 'left' not found/);
      },
    );

    it(
      'deletes a layout',
      async () => {
        const harness = await startHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({ 'layouts:create': { name: 'badge' } });
        await harness.commands.execute({ 'layouts:delete': { name: 'badge' } });
        expect(layouts(harness).badge).toBeUndefined();
      },
    );

    it(
      'persists layouts across restart, including a deleted seeded main',
      async () => {
        const first = await startHarness();
        dataDir = first.dataDir;

        await first.commands.execute({
          'layouts:create': {
            name: 'split',
            areas: { left: FULL_AREA },
          },
        });
        await first.commands.execute({ 'layouts:delete': { name: 'main' } });
        await first.store.flush();

        const second = await startHarness(dataDir);

        expect(layouts(second)).toEqual({
          split: {
            name: 'split',
            visible: true,
            order: 0,
            areas: {
              left: {
                ...FULL_AREA,
                screen: 'left',
              },
            },
          },
        });
      },
    );
  },
);
