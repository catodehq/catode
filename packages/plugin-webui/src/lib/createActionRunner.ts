import { createSignal } from 'solid-js';
import { createFormErrors } from '@/lib/createFormErrors';
import type { FormErrors } from '@/lib/createFormErrors';

// Pass the form's own errors when the action submits fields, so a field's error shows at the field.
export function createActionRunner<F extends string = never>(errors: FormErrors<F> = createFormErrors<F>()) {
  const [
    pending,
    setPending,
  ] = createSignal<string | null>(null);

  const run = (
    id: string,
    action: () => Promise<unknown>,
  ) => async (): Promise<void> => {
    errors.clear();
    setPending(id);
    try {
      await action();
    } catch (err) {
      errors.fail(err);
    } finally {
      setPending(null);
    }
  };

  const status = (id: string): 'processing' | undefined => (pending() === id ? 'processing' : undefined);

  return {
    error: errors.form,
    pending,
    status,
    run,
  };
}
