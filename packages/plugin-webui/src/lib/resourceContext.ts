import {
  createContext,
  useContext,
} from 'solid-js';
import type { Context } from 'solid-js';
import type { LiveResource } from '@/lib/createLiveResource';

export type ResourceContextValue<T> = {
  list: LiveResource<T[]>;
};

export type ResourceContext<T> = {
  Context: Context<ResourceContextValue<T> | undefined>;
  use: () => ResourceContextValue<T>;
};

export function createResourceContext<T>(label: string): ResourceContext<T> {
  const Context = createContext<ResourceContextValue<T>>();
  const use = (): ResourceContextValue<T> => {
    const value = useContext(Context);
    if (value === undefined) {
      throw new Error(`${label} context is only available inside its list layout`);
    }
    return value;
  };
  return {
    Context,
    use,
  };
}
