import type * as z from 'zod';
import type { DeepReadonly } from '@/core/storage';

export type SettingsHandle<S> = {
  get: () => DeepReadonly<S>;
  subscribe: <R>(
    selector: (state: DeepReadonly<S>) => R,
    listener: (next: R, previous: R) => void,
  ) => () => void;
  /** `null` for a key removes it. */
  update: (patch: { [K in keyof S]?: S[K] | null }) => Promise<void>;
};

export type PluginSettingsApi = {
  register: <S>(schema: z.ZodType<S>) => SettingsHandle<S>;
  get: (plugin: string) => unknown;
  describeJsonSchema: () => Record<string, unknown>;
  pluginNames: () => string[];
};

export type SettingsState = Record<string, unknown>;

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'settings:set': {
      args: {
        plugin: string;
        patch: Record<string, unknown>;
      };
    };
  }
}
