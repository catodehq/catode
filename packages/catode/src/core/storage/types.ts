import type { ZodType } from 'zod';

export type DeepReadonly<T> = T extends (...args: unknown[]) => unknown
  ? T
  : T extends ReadonlyArray<infer U>
    ? ReadonlyArray<DeepReadonly<U>>
    : T extends object
      ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
      : T;

type SliceBase<S> = {
  name: string;
  initialState: S;
  reducer: (state: S, event: string, payload: unknown) => S;
};

export type MemorySlice<S> = SliceBase<S> & {
  persistent?: false;
  stateSchema?: never;
  version?: never;
  migrations?: never;
};

/** Takes the stored state of one version and returns the state of the next, synchronously. */
export type SliceMigration = (state: unknown) => unknown;

/**
 * `stateSchema` validates the snapshot read back from disk; a mismatch falls back to `initialState`.
 * `version` is the version of the stored shape, 1 when omitted.
 * `migrations` is keyed by the version a function takes: `migrations[2]` turns version 2 into version 3.
 * The keys are a run without gaps that ends at `version - 1`; a snapshot older than the lowest key is set aside.
 */
export type PersistentSlice<S> = SliceBase<S> & {
  persistent: true;
  stateSchema: ZodType<S>;
  version?: number;
  migrations?: Readonly<Record<number, SliceMigration>>;
};

export type Slice<S> = MemorySlice<S> | PersistentSlice<S>;

export type SliceHandle<S> = {
  name: string;
  get: () => DeepReadonly<S>;
  select: <R>(selector: (state: DeepReadonly<S>) => R) => R;
  subscribe: <R>(
    selector: (state: DeepReadonly<S>) => R,
    listener: (next: R, previous: R) => void,
  ) => () => void;
};
