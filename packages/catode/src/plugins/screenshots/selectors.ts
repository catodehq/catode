import type {
  ScreenshotEntry,
  ScreenshotsState,
} from './types';

export const DEFAULT_RENDERER = 'main';

export function listScreenshots(state: ScreenshotsState): ScreenshotEntry[] {
  return Object.values(state).flat();
}

export function listLatestScreenshots(state: ScreenshotsState): ScreenshotEntry[] {
  return Object.values(state).flatMap((entries) => entries.slice(
    0,
    1,
  ));
}

export function findScreenshot(
  state: ScreenshotsState,
  id: string,
): ScreenshotEntry | undefined {
  for (const entries of Object.values(state)) {
    const match = entries.find((entry) => entry.id === id);
    if (match !== undefined) {
      return match;
    }
  }
  return undefined;
}

export function findLatestScreenshot(
  state: ScreenshotsState,
  renderer: string,
): ScreenshotEntry | undefined {
  return state[renderer]?.[0];
}
