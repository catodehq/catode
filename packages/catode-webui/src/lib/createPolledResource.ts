import {
  createResource,
  onCleanup,
} from 'solid-js';
import type { Resource } from 'solid-js';

// Re-fetches on an interval while the tab is visible, so a dashboard left open
// tracks changes made from the CLI, MQTT, cron, or another browser.
export function createPolledResource<T>(
  fetcher: () => Promise<T>,
  intervalMs: number,
): [Resource<T>, () => void] {
  const [
    resource,
    { refetch },
  ] = createResource(fetcher);
  const tick = (): void => {
    if (document.visibilityState === 'visible') {
      void refetch();
    }
  };
  const timer = setInterval(
    tick,
    intervalMs,
  );
  document.addEventListener(
    'visibilitychange',
    tick,
  );
  onCleanup(() => {
    clearInterval(timer);
    document.removeEventListener(
      'visibilitychange',
      tick,
    );
  });
  return [
    resource,
    () => {
      void refetch();
    },
  ];
}
