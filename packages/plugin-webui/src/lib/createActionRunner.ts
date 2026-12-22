import { createSignal } from 'solid-js';
import { describeError } from '@/api/client';

export function createActionRunner() {
  const [
    error,
    setError,
  ] = createSignal<string | null>(null);
  const [
    pending,
    setPending,
  ] = createSignal<string | null>(null);

  const run = (
    id: string,
    action: () => Promise<unknown>,
  ) => async (): Promise<void> => {
    setError(null);
    setPending(id);
    try {
      await action();
    } catch (err) {
      setError(describeError(err));
    } finally {
      setPending(null);
    }
  };

  const status = (id: string): 'processing' | undefined => (pending() === id ? 'processing' : undefined);

  return {
    error,
    pending,
    status,
    run,
  };
}
