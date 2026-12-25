import {
  describe,
  expect,
  it,
} from 'vitest';
import {
  findLatestScreenshot,
  findScreenshot,
  listLatestScreenshots,
  listScreenshots,
} from './selectors';
import type {
  ScreenshotEntry,
  ScreenshotsState,
} from './types';

function entry(
  id: string,
  renderer: string,
): ScreenshotEntry {
  return {
    id,
    renderer,
    takenAt: `2026-05-30T00:00:00.000Z`,
    path: `/data/${renderer}/${id}.png`,
    thumbPath: `/data/${renderer}/${id}.thumb.png`,
    width: 1,
    height: 1,
    bytes: 1,
    latest: false,
  };
}

const state: ScreenshotsState = {
  main: [
    entry(
      'm2',
      'main',
    ),
    entry(
      'm1',
      'main',
    ),
  ],
  kitchen: [
    entry(
      'k1',
      'kitchen',
    ),
  ],
};

describe(
  'screenshots selectors',
  () => {
    it(
      'listScreenshots flattens all renderers (renderer groups, newest-first within)',
      () => {
        expect(listScreenshots(state).map((e) => e.id)).toEqual([
          'm2',
          'm1',
          'k1',
        ]);
        expect(listScreenshots({})).toEqual([]);
      },
    );

    it(
      'listLatestScreenshots returns the head of every renderer array',
      () => {
        expect(listLatestScreenshots({
          ...state,
          hallway: [],
        }).map((e) => e.id)).toEqual([
          'm2',
          'k1',
        ]);
        expect(listLatestScreenshots({})).toEqual([]);
      },
    );

    it(
      'findScreenshot locates an entry by global id across renderers',
      () => {
        expect(findScreenshot(
          state,
          'k1',
        )?.renderer).toBe('kitchen');
        expect(findScreenshot(
          state,
          'm1',
        )?.renderer).toBe('main');
        expect(findScreenshot(
          state,
          'nope',
        )).toBeUndefined();
      },
    );

    it(
      'findLatestScreenshot returns the head of a renderer array',
      () => {
        expect(findLatestScreenshot(
          state,
          'main',
        )?.id).toBe('m2');
        expect(findLatestScreenshot(
          state,
          'kitchen',
        )?.id).toBe('k1');
        expect(findLatestScreenshot(
          state,
          'absent',
        )).toBeUndefined();
      },
    );
  },
);
