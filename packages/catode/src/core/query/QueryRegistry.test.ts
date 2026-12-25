import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { z } from 'zod';
import { createReducer } from '@/core/storage';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { isAppError } from '@/lib/errors';
import { parseQuery } from './QueryRegistry';

type Room = {
  name: string;
  floor: number;
  free: boolean;
};
type RoomsState = Record<string, Room>;
type FloorsState = { closed: number[] };

const ROOMS: RoomsState = {
  attic: {
    name: 'attic',
    floor: 3,
    free: true,
  },
  cellar: {
    name: 'cellar',
    floor: 0,
    free: true,
  },
  lobby: {
    name: 'lobby',
    floor: 0,
    free: false,
  },
};

function caught(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe(
  'QueryRegistry',
  () => {
    let harness: TestHarness;

    beforeEach(async () => {
      harness = await createTestHarness({ prefix: 'catode-query-' });
      harness.store.register<RoomsState>({
        name: 'rooms',
        initialState: ROOMS,
        persistent: false,
        reducer: createReducer<RoomsState>({}),
      });
      harness.store.register<FloorsState>({
        name: 'floors',
        initialState: { closed: [3] },
        persistent: false,
        reducer: createReducer<FloorsState>({}),
      });
      harness.store.register<{ secret: string }>({
        name: 'vault',
        initialState: { secret: 'hunter2' },
        persistent: false,
        reducer: createReducer<{ secret: string }>({}),
      });
    });

    afterEach(async () => {
      await harness.cleanup();
    });

    const registerFree = (): void => {
      harness.queries.register({
        name: 'rooms:free',
        slices: [
          'rooms',
          'floors',
        ],
        schema: z.object({ floor: z.number().int().default(0) }),
        select: (
          {
            rooms,
            floors,
          }: { rooms: RoomsState;
            floors: FloorsState; },
          { floor },
        ) => (floors.closed.includes(floor)
          ? []
          : Object.values(rooms).filter((room) => room.free && room.floor === floor)
              .map((room) => room.name)),
      });
    };

    it(
      'reads through select with the declared slices and the parsed args',
      () => {
        registerFree();
        expect(harness.queries.read(
          'rooms:free',
          { floor: 0 },
        )).toEqual(['cellar']);
        expect(harness.queries.read(
          'rooms:free',
          { floor: 3 },
        )).toEqual([]);
      },
    );

    it(
      'fills schema defaults, also when no args are passed',
      () => {
        registerFree();
        expect(harness.queries.read(
          'rooms:free',
          {},
        )).toEqual(['cellar']);
        expect(harness.queries.read('rooms:free')).toEqual(['cellar']);
      },
    );

    it(
      'passes select the declared slices and no others',
      () => {
        let received: Record<string, unknown> = {};
        harness.queries.register({
          name: 'rooms:keys',
          slices: ['rooms'],
          schema: z.object({}),
          select: (state: { rooms: RoomsState }) => {
            received = state;
            return null;
          },
        });
        harness.queries.read('rooms:keys');
        expect(Object.keys(received)).toEqual(['rooms']);
      },
    );

    it(
      'sees the state as it is at the time of the read',
      () => {
        harness.store.register<{ count: number }>({
          name: 'counter',
          initialState: { count: 0 },
          persistent: false,
          reducer: (
            state,
            event,
          ) => (event === 'counter:incremented' ? { count: state.count + 1 } : state),
        });
        harness.queries.register({
          name: 'counter:value',
          slices: ['counter'],
          schema: z.object({}),
          select: ({ counter }: { counter: { count: number } }) => counter.count,
        });
        expect(harness.queries.read('counter:value')).toBe(0);
        harness.bus.emit(
          'counter:incremented',
          {},
        );
        expect(harness.queries.read('counter:value')).toBe(1);
      },
    );

    it(
      'refuses a second query of the same name',
      () => {
        registerFree();
        const error = caught(registerFree);
        expect(isAppError(error) && error.name).toBe('QueryAlreadyRegisteredError');
      },
    );

    it(
      'refuses an unknown query',
      () => {
        const error = caught(() => harness.queries.read('rooms:nope'));
        expect(isAppError(error) && error.name).toBe('UnknownQueryError');
        expect(isAppError(error) && error.message).toBe('[query] Unknown query: \'rooms:nope\'');
      },
    );

    it(
      'refuses args that do not fit the schema, naming the field',
      () => {
        registerFree();
        const error = caught(() => harness.queries.read(
          'rooms:free',
          { floor: 'ground' },
        ));
        expect(isAppError(error) && error.name).toBe('InvalidQueryArgsError');
        expect(isAppError(error) && error.message).toMatch(/^\[query\] Invalid args for query 'rooms:free': floor: /);
        expect(isAppError(error) && error.cause).toBeInstanceOf(z.ZodError);
      },
    );

    it(
      'refuses a select that returns a promise',
      () => {
        harness.queries.register({
          name: 'rooms:later',
          slices: ['rooms'],
          schema: z.object({}),
          select: async () => 'later',
        });
        const error = caught(() => harness.queries.read('rooms:later'));
        expect(isAppError(error) && error.name).toBe('QueryNotSynchronousError');
      },
    );

    it(
      'lets an error thrown by select through',
      () => {
        harness.queries.register({
          name: 'rooms:get',
          slices: ['rooms'],
          schema: z.object({ name: z.string() }),
          select: (
            { rooms }: { rooms: RoomsState },
            { name },
          ) => {
            const room = rooms[name];
            if (room === undefined) {
              throw harness.pluginContextFor('rooms').createError({
                name: 'RoomNotFoundError',
                message: `No room '${name}'`,
              });
            }
            return room;
          },
        });
        const error = caught(() => harness.queries.read(
          'rooms:get',
          { name: 'roof' },
        ));
        expect(isAppError(error) && error.name).toBe('RoomNotFoundError');
      },
    );

    describe(
      'assertSlices',
      () => {
        it(
          'passes when every declared slice is registered',
          () => {
            registerFree();
            expect(() => harness.queries.assertSlices()).not.toThrow();
          },
        );

        it(
          'names the query and the slice nobody registered',
          () => {
            harness.queries.register({
              name: 'rooms:booked',
              slices: [
                'rooms',
                'bookings',
              ],
              schema: z.object({}),
              select: () => null,
            });
            const error = caught(() => harness.queries.assertSlices());
            expect(isAppError(error) && error.name).toBe('QuerySliceMissingError');
            expect(isAppError(error) && error.metadata).toEqual({
              query: 'rooms:booked',
              missing: ['bookings'],
            });
          },
        );

        it(
          'checks a query registered afterwards when it is registered',
          () => {
            harness.queries.assertSlices();
            const error = caught(() => harness.queries.register({
              name: 'rooms:booked',
              slices: ['bookings'],
              schema: z.object({}),
              select: () => null,
            }));
            expect(isAppError(error) && error.name).toBe('QuerySliceMissingError');
            expect(caught(() => harness.queries.read('rooms:booked'))).toMatchObject({ name: 'UnknownQueryError' });
          },
        );
      },
    );

    it(
      'describes each query with its slices and the JSON Schema of what a caller passes',
      () => {
        registerFree();
        harness.queries.register({
          name: 'rooms:keys',
          description: 'The names of all rooms.',
          slices: ['rooms'],
          schema: z.object({}),
          select: ({ rooms }: { rooms: RoomsState }) => Object.keys(rooms),
        });
        const [
          free,
          keys,
        ] = harness.queries.describe();
        expect(free).toMatchObject({
          name: 'rooms:free',
          slices: [
            'rooms',
            'floors',
          ],
          schema: {
            type: 'object',
            properties: { floor: { type: 'integer' } },
          },
        });
        expect(free).not.toHaveProperty('description');
        expect((free!.schema as { required?: string[] }).required ?? []).not.toContain('floor');
        expect(keys).toMatchObject({
          name: 'rooms:keys',
          description: 'The names of all rooms.',
          slices: ['rooms'],
        });
      },
    );

    it(
      'getReadRole: the declared role, viewer when none is declared or the query is unknown',
      () => {
        registerFree();
        harness.queries.register({
          name: 'vault:secret',
          slices: ['vault'],
          schema: z.object({}),
          select: ({ vault }: { vault: { secret: string } }) => vault.secret,
          readRole: 'admin',
        });
        expect(harness.queries.getReadRole('vault:secret')).toBe('admin');
        expect(harness.queries.getReadRole('rooms:free')).toBe('viewer');
        expect(harness.queries.getReadRole('rooms:nope')).toBe('viewer');
      },
    );

    it(
      'rejects at compile time a slice that select does not receive',
      () => {
        harness.queries.register({
          name: 'rooms:typed',
          // @ts-expect-error -- 'floors' is not a key of the state select declares
          slices: ['floors'],
          schema: z.object({}),
          select: ({ rooms }: { rooms: RoomsState }) => rooms,
        });
        expect(harness.queries.describe().map((query) => query.name)).toEqual(['rooms:typed']);
      },
    );
  },
);

describe(
  'parseQuery',
  () => {
    it(
      'splits { name: args }',
      () => {
        expect(parseQuery({ 'rooms:free': { floor: 2 } })).toEqual({
          name: 'rooms:free',
          args: { floor: 2 },
        });
      },
    );

    it.each([
      [
        'no key',
        {},
      ],
      [
        'two keys',
        {
          a: {},
          b: {},
        },
      ],
      [
        'args that are not an object',
        { 'rooms:free': 2 },
      ],
      [
        'args that are an array',
        { 'rooms:free': [] },
      ],
    ])(
      'refuses %s',
      (
        _label,
        query,
      ) => {
        const error = caught(() => parseQuery(query));
        expect(isAppError(error) && error.name).toBe('MalformedQueryError');
      },
    );
  },
);
