import type { OutputEntry } from '@/api/types';
import { createResourceContext } from '@/lib/resourceContext';

export const FLASH_PREFIX = 'flash:';

export const outputsContext = createResourceContext<OutputEntry>('Outputs');
export const useOutputs = outputsContext.use;

export const isFlashEntry = (entry: OutputEntry): boolean => entry.name.startsWith(FLASH_PREFIX);

export function findFlash(
  entries: OutputEntry[] | undefined,
  output: string,
): OutputEntry | undefined {
  return entries?.find((entry) => entry.name === `${FLASH_PREFIX}${output}`);
}
