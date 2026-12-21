import type { ScreenEntry } from '@/api/types';
import { createResourceContext } from '@/lib/resourceContext';

export const FLASH_PREFIX = 'flash:';

export const screensContext = createResourceContext<ScreenEntry>('Screens');
export const useScreens = screensContext.use;

export const isFlashEntry = (entry: ScreenEntry): boolean => entry.name.startsWith(FLASH_PREFIX);

export function findFlash(
  entries: ScreenEntry[] | undefined,
  screen: string,
): ScreenEntry | undefined {
  return entries?.find((entry) => entry.name === `${FLASH_PREFIX}${screen}`);
}
