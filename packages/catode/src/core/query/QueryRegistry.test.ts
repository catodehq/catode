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
import {
  parseQuery,
  QueryRegistry,
} from './QueryRegistry';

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

    const read = (
      name: string,
      args?: Record<string, unknown>,
    ): unknown => harness.queries.read(
      name,
      args,
    );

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
        expect(read(
          'rooms:free',
          { floor: 0 },
        )).toEqual(['cellar']);
        expect(read(
          'rooms:free',
          { floor: 3 },
        )).toEqual([]);
      },
    );

    it(
      'fills schema defaults, also when no args are passed',
      () => {
        registerFree();
        expect(read(
          'rooms:free',
          {},
        )).toEqual(['cellar']);
        expect(read('rooms:free')).toEqual(['cellar']);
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
        read('rooms:keys');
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
        expect(read('counter:value')).toBe(0);
        harness.bus.emit(
          'counter:incremented',
          {},
        );
        expect(read('counter:value')).toBe(1);
      },
    );

    it(
      'refuses a second query of the same name',
      () => {
        registerFree();
        const error = caught(registerFree);
        expect(error).toMatchObject({ name: 'QueryAlreadyRegisteredError' });
      },
    );

    it(
      'refuses an unknown query',
      () => {
        const error = caught(() => read('rooms:nope'));
        expect(error).toMatchObject({
          name: 'UnknownQueryError',
          message: '[query] Unknown query: \'rooms:nope\'',
        });
      },
    );

    it(
      'refuses args that do not fit the schema, naming the field',
      () => {
        registerFree();
        const error = caught(() => read(
          'rooms:free',
          { floor: 'ground' },
        ));
        expect(error).toMatchObject({
          name: 'InvalidQueryArgsError',
          message: expect.stringMatching(/^\[query\] Invalid args for query 'rooms:free': floor: /),
          cause: expect.any(z.ZodError),
        });
      },
    );

    it(
      'refuses an argument the query does not declare',
      () => {
        registerFree();
        const error = caught(() => read(
          'rooms:free',
          { flor: 2 },
        ));
        expect(error).toMatchObject({
          name: 'InvalidQueryArgsError',
          message: '[query] Invalid args for query \'rooms:free\': Unknown key: \'flor\'',
          cause: expect.any(z.ZodError),
        });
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
        const error = caught(() => read('rooms:later'));
        expect(error).toMatchObject({ name: 'QueryNotSynchronousError' });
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
        const error = caught(() => read(
          'rooms:get',
          { name: 'roof' },
        ));
        expect(error).toMatchObject({ name: 'RoomNotFoundError' });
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
            expect(error).toMatchObject({
              name: 'QuerySliceMissingError',
              metadata: {
                query: 'rooms:booked',
                missing: ['bookings'],
              },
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
            expect(error).toMatchObject({ name: 'QuerySliceMissingError' });
            expect(caught(() => read('rooms:booked'))).toMatchObject({ name: 'UnknownQueryError' });
          },
        );
      },
    );

    describe(
      'forPlugin',
      () => {
        const booked = {
          name: 'rooms:booked',
          slices: ['bookings' as const],
          schema: z.object({}),
          select: (_state: { bookings: unknown }) => null,
        };

        it(
          'registers into the one registry, which every view reads',
          () => {
            harness.queries.forPlugin('rooms').register({
              name: 'rooms:count',
              slices: ['rooms'],
              schema: z.object({}),
              select: ({ rooms }: { rooms: RoomsState }) => Object.keys(rooms).length,
              readRole: 'operator',
            });
            const other = harness.queries.forPlugin('other');
            expect(other.read(
              'rooms:count' as string,
              {},
            )).toBe(3);
            expect(read('rooms:count')).toBe(3);
            expect(other.describe().map((query) => query.name)).toEqual(['rooms:count']);
            expect(other.getReadRole('rooms:count')).toBe('operator');
          },
        );

        it(
          'names the plugin whose query reads a slice nobody registered',
          () => {
            harness.queries.forPlugin('rooms').register(booked);
            expect(caught(() => harness.queries.assertSlices())).toMatchObject({
              name: 'QuerySliceMissingError',
              metadata: {
                query: 'rooms:booked',
                missing: ['bookings'],
                plugin: 'rooms',
              },
            });
          },
        );

        it(
          'names the plugin also when the query is registered after the check',
          () => {
            harness.queries.assertSlices();
            expect(caught(() => harness.queries.forPlugin('rooms').register(booked))).toMatchObject({
              name: 'QuerySliceMissingError',
              metadata: { plugin: 'rooms' },
            });
          },
        );

        it(
          'names no plugin for a query registered on the registry itself',
          () => {
            harness.queries.register(booked);
            const error = caught(() => harness.queries.assertSlices()) as { metadata: Record<string, unknown> };
            expect(error.metadata).toEqual({
              query: 'rooms:booked',
              missing: ['bookings'],
            });
          },
        );
      },
    );

    it(
      'does not compile with a mistyped name or with args of the wrong type',
      () => {
        // @ts-expect-error -- no query has this name
        expect(caught(() => harness.queries.read('channels:gte'))).toMatchObject({ name: 'UnknownQueryError' });
        // @ts-expect-error -- `name` is a string
        expect(caught(() => harness.queries.read(
          'channels:get',
          { name: 5 },
        ))).toMatchObject({ name: 'UnknownQueryError' });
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
          slices: ['rooms'],
          schema: z.object({}),
          select: () => 'hunter2',
          readRole: 'admin',
        });
        expect(harness.queries.getReadRole('vault:secret')).toBe('admin');
        expect(harness.queries.getReadRole('rooms:free')).toBe('viewer');
        expect(harness.queries.getReadRole('rooms:nope')).toBe('viewer');
      },
    );

    it(
      'checks at compile time that the schema of a query in QueryMap takes what the entry declares',
      () => {
        new QueryRegistry({ store: harness.store }).register({
          name: 'channels:get',
          slices: ['rooms'],
          // @ts-expect-error -- the entry declares `name`, this schema takes `nmae`
          schema: z.object({ nmae: z.string() }),
          select: (_state: { rooms: RoomsState }) => undefined,
        });
        new QueryRegistry({ store: harness.store }).register({
          name: 'channels:get',
          slices: ['rooms'],
          // @ts-expect-error -- this schema requires `provider`, which the entry does not declare
          schema: z.object({
            name: z.string(),
            provider: z.string(),
          }),
          select: (_state: { rooms: RoomsState }) => undefined,
        });
      },
    );

    it(
      'checks at compile time what select returns for a query in QueryMap',
      () => {
        new QueryRegistry({ store: harness.store }).register({
          name: 'channels:get',
          slices: ['rooms'],
          schema: z.object({ name: z.string() }),
          // @ts-expect-error -- the entry declares a channel or nothing, not a number
          select: (
            { rooms }: { rooms: RoomsState },
            { name },
          ) => rooms[name]?.floor,
        });
        new QueryRegistry({ store: harness.store }).register({
          name: 'rooms:floor-of',
          slices: ['rooms'],
          schema: z.object({ name: z.string() }),
          select: (
            { rooms }: { rooms: RoomsState },
            { name },
          ) => rooms[name],
        });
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
        expect(error).toMatchObject({ name: 'MalformedQueryError' });
      },
    );
  },
);
