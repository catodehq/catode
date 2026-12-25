import {
  createResource,
  onCleanup,
} from 'solid-js';
import type { Resource } from 'solid-js';
import { screenshots } from '@/api/resources';
import type { ScreenshotEntry } from '@/api/types';

// The PNG needs the Authorization header, so it is fetched and shown through an object URL.
export function createScreenshotImage(entry: () => ScreenshotEntry | undefined): Resource<string | null> {
  let current: string | null = null;
  const release = (): void => {
    if (current !== null) {
      URL.revokeObjectURL(current);
      current = null;
    }
  };
  onCleanup(release);

  const [image] = createResource(
    () => entry()?.id,
    async () => {
      const shot = entry();
      if (shot === undefined) {
        release();
        return null;
      }
      const blob = await screenshots.image(shot.id);
      release();
      current = URL.createObjectURL(blob);
      return current;
    },
  );
  return image;
}
