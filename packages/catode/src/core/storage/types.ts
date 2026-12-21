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

export type MemorySlice<S> = SliceBase<S> & { persistent?: false };

/** `stateSchema` validates the snapshot read back from disk; a mismatch falls back to `initialState`. */
export type PersistentSlice<S> = SliceBase<S> & {
  persistent: true;
  stateSchema: ZodType<S>;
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
