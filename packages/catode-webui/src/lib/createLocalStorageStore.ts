import {
  createEffect,
  onCleanup,
} from 'solid-js';
import type {
  SetStoreFunction,
  Store,
} from 'solid-js/store';
import {
  createStore,
  reconcile,
} from 'solid-js/store';

const isClientRuntime = typeof window !== 'undefined';

// Must be created under a reactive owner (component or createRoot); the persist
// effect and storage listener need one.
export function createLocalStorageStore<T extends object>(
  name: string,
  init: T,
): [Store<T>, SetStoreFunction<T>] {
  if (!isClientRuntime) {
    return createStore<T>(init);
  }

  const localState = localStorage.getItem(name);
  const [
    state,
    setState,
  ] = createStore<T>(localState !== null ? (JSON.parse(localState) as T) : init);

  createEffect(() => {
    localStorage.setItem(
      name,
      JSON.stringify(state),
    );
  });

  const onStorage = (event: StorageEvent) => {
    if (event.key === name && event.newValue !== null) {
      setState(reconcile(JSON.parse(event.newValue) as T));
    }
  };

  window.addEventListener(
    'storage',
    onStorage,
  );
  onCleanup(() => {
    window.removeEventListener(
      'storage',
      onStorage,
    );
  });

  return [
    state,
    setState,
  ];
}
