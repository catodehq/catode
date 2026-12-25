import {
  createSignal,
  onCleanup,
} from 'solid-js';
import { subscribeToChanges } from '@/api/changeStream';

export type LiveResource<T> = {
  (): T | undefined;
  // True only until the first response: a refresh never blanks the view.
  readonly loading: boolean;
  readonly error: unknown;
};

// Keeps the previous object wherever the new value is equal to it, so a refresh
// only changes the identity of what actually changed and views keyed on an
// item (an open edit form) are not remounted by unrelated updates.
export function shareStructure<T>(
  previous: unknown,
  next: T,
): T {
  if (JSON.stringify(previous) === JSON.stringify(next)) {
    return previous as T;
  }
  if (!Array.isArray(previous) || !Array.isArray(next)) {
    return next;
  }
  const known = new Map<string, unknown>(previous.map((item: unknown) => [
    JSON.stringify(item),
    item,
  ]));
  return next.map((item: unknown) => known.get(JSON.stringify(item)) ?? item) as T;
}

// Re-reads whenever the service reports a change to one of `slices`, so the
// view tracks changes made here, from the CLI, MQTT, cron, or another browser.
export function createLiveResource<T>(
  fetcher: () => Promise<T>,
  slices: readonly string[] | ((slice: string) => boolean),
): LiveResource<T> {
  const concerns = typeof slices === 'function' ? slices : (slice: string): boolean => slices.includes(slice);
  const [
    value,
    setValue,
  ] = createSignal<T>();
  const [
    error,
    setError,
  ] = createSignal<unknown>();
  const [
    loading,
    setLoading,
  ] = createSignal(true);
  let latestRequest = 0;

  const load = async (): Promise<void> => {
    latestRequest += 1;
    const request = latestRequest;
    try {
      const next = await fetcher();
      if (request === latestRequest) {
        setValue(() => shareStructure(
          value(),
          next,
        ));
        setError(undefined);
      }
    } catch (err) {
      if (request === latestRequest) {
        setError(err);
      }
    } finally {
      setLoading(false);
    }
  };

  void load();
  onCleanup(subscribeToChanges((slice) => {
    if (slice === null || concerns(slice)) {
      void load();
    }
  }));

  return Object.defineProperties(
    () => value(),
    {
      loading: { get: loading },
      error: { get: error },
    },
  ) as LiveResource<T>;
}
