import { produce } from 'immer';
import type { Draft } from 'immer';
import type { EventMap } from '@catode/catode';

type Handler<S, P> = (state: Draft<S>, payload: P) => S | void;

export type ReducerHandlers<S> = {
  [K in keyof EventMap]?: Handler<S, EventMap[K]>;
};

export function createReducer<S>(handlers: ReducerHandlers<S>): (state: S, event: string, payload: unknown) => S {
  return (
    state,
    event,
    payload,
  ) => {
    const handler = handlers[event as keyof EventMap];
    if (!handler) {
      return state;
    }
    return produce(
      state,
      (draft) => {
        const result = (handler as Handler<S, unknown>)(
          draft as Draft<S>,
          payload,
        );
        return result as Draft<S> | undefined;
      },
    );
  };
}
