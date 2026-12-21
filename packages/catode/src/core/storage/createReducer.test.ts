import {
  describe,
  expect,
  it,
} from 'vitest';
import { createReducer } from './createReducer';

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'cr:bump': { by: number };
    'cr:reset': Record<string, never>;
    'cr:set_nested': { path: string;
      value: string; };
    'cr:unrelated': Record<string, never>;
  }
}

type State = {
  count: number;
  flag: boolean;
  nested: { items: Record<string, string> };
};

const initial: State = {
  count: 0,
  flag: false,
  nested: { items: {} },
};

describe(
  'createReducer',
  () => {
    it(
      'mutating the draft produces a new state',
      () => {
        const reducer = createReducer<State>({
          'cr:bump': (
            state,
            payload,
          ) => {
            state.count += payload.by;
          },
        });
        const next = reducer(
          initial,
          'cr:bump',
          { by: 5 },
        );
        expect(next.count).toBe(5);
        expect(next).not.toBe(initial);
      },
    );

    it(
      'returning a value replaces state entirely',
      () => {
        const reducer = createReducer<State>({
          'cr:reset': () => ({
            count: 0,
            flag: false,
            nested: { items: {} },
          }),
        });
        const dirty = {
          ...initial,
          count: 99,
          flag: true,
        };
        const next = reducer(
          dirty,
          'cr:reset',
          {},
        );
        expect(next).toEqual(initial);
      },
    );

    it(
      'returns the same reference when no handler matches',
      () => {
        const reducer = createReducer<State>({
          'cr:bump': (
            state,
            payload,
          ) => {
            state.count += payload.by;
          },
        });
        const next = reducer(
          initial,
          'cr:unrelated',
          {},
        );
        expect(next).toBe(initial);
      },
    );

    it(
      'returns the same reference when handler does not mutate',
      () => {
        const reducer = createReducer<State>({
          'cr:bump': () => undefined,
        });
        const next = reducer(
          initial,
          'cr:bump',
          { by: 1 },
        );
        expect(next).toBe(initial);
      },
    );

    it(
      'supports nested updates via Immer drafts',
      () => {
        const reducer = createReducer<State>({
          'cr:set_nested': (
            state,
            payload,
          ) => {
            state.nested.items[payload.path] = payload.value;
          },
        });
        const next = reducer(
          initial,
          'cr:set_nested',
          {
            path: 'foo',
            value: 'bar',
          },
        );
        expect(next.nested.items).toEqual({ foo: 'bar' });
        expect(initial.nested.items).toEqual({});
      },
    );

    it(
      'does not share mutated objects with the previous state',
      () => {
        const reducer = createReducer<State>({
          'cr:set_nested': (
            state,
            payload,
          ) => {
            state.nested.items[payload.path] = payload.value;
          },
        });
        const next = reducer(
          initial,
          'cr:set_nested',
          {
            path: 'a',
            value: '1',
          },
        );
        expect(next.nested).not.toBe(initial.nested);
        expect(next.nested.items).not.toBe(initial.nested.items);
      },
    );
  },
);
