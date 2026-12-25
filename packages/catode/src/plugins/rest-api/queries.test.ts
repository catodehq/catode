import {
  createHash,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import {
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';
import { createReducer } from '@/core/storage';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { z } from '@/core/zod';
import { plugin as authPlugin } from '@/plugins/auth';
import { buildServer } from './runtime';

const REMOTE = '203.0.113.5';

type RoomsState = Record<string, { floor: number }>;
type Role = 'viewer' | 'operator' | 'admin';
type Api = Awaited<ReturnType<typeof buildServer>>;

function bearer(secret: string): Record<string, string> {
  return { authorization: `Bearer ${secret}` };
}

async function setup(authEnabled = false): Promise<{
  harness: TestHarness;
  api: Api;
}> {
  const harness = await createTestHarness({
    prefix: 'catode-restapi-queries-',
    plugins: [authPlugin],
    ...(authEnabled ? { configRaw: { auth: { enabled: true } } } : {}),
  });
  await authPlugin.onRegister?.(harness.pluginContextFor('auth'));
  harness.store.register<RoomsState>({
    name: 'rooms',
    initialState: {
      attic: { floor: 3 },
      cellar: { floor: 0 },
    },
    persistent: false,
    reducer: createReducer<RoomsState>({}),
  });
  const rooms = harness.pluginContextFor('rooms');
  harness.queries.register({
    name: 'rooms:on-floor',
    slices: ['rooms'],
    schema: z.object({ floor: z.number().int().default(0) }),
    select: (
      { rooms: state }: { rooms: RoomsState },
      { floor },
    ) => Object.keys(state).filter((name) => state[name]!.floor === floor),
  });
  harness.queries.register({
    name: 'rooms:floor-of',
    slices: ['rooms'],
    schema: z.object({ name: z.string() }),
    select: (
      { rooms: state }: { rooms: RoomsState },
      { name },
    ) => state[name]?.floor,
  });
  harness.queries.register({
    name: 'rooms:require',
    slices: ['rooms'],
    schema: z.object({ name: z.string() }),
    select: (
      { rooms: state }: { rooms: RoomsState },
      { name },
    ) => {
      if (state[name] === undefined) {
        throw rooms.createError({
          name: 'RoomNotFoundError',
          message: `No room '${name}'`,
        });
      }
      return state[name];
    },
  });
  harness.queries.register({
    name: 'rooms:door-codes',
    slices: ['rooms'],
    schema: z.object({}),
    select: () => ({ attic: '4711' }),
    readRole: 'admin',
  });
  const api = await buildServer(
    harness.pluginContextFor('rest-api'),
    {
      host: '127.0.0.1',
      port: 0,
      cors: false,
      trustProxy: [],
    },
  );
  return {
    harness,
    api,
  };
}

async function pair(
  harness: TestHarness,
  role: Role,
): Promise<string> {
  const secret = randomBytes(24).toString('base64url');
  const id = randomUUID();
  await harness.commands.execute({
    'auth:request': {
      id,
      name: `${role}-client`,
      requestedRole: role,
      tokenHash: createHash('sha256').update(secret)
        .digest('hex'),
    },
  });
  await harness.commands.execute({ 'auth:approve': { id } });
  return secret;
}

describe(
  'rest-api queries',
  () => {
    let harness: TestHarness | undefined;
    let api: Api | undefined;

    const start = async (authEnabled = false): Promise<{
      harness: TestHarness;
      api: Api;
    }> => {
      const made = await setup(authEnabled);
      harness = made.harness;
      api = made.api;
      return made;
    };

    afterEach(async () => {
      await api?.close();
      await harness?.cleanup();
      api = undefined;
      harness = undefined;
    });

    describe(
      'POST /queries',
      () => {
        it(
          'answers { result } for { name: args }',
          async () => {
            const { api: server } = await start();
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/queries',
              payload: { 'rooms:on-floor': { floor: 3 } },
            });
            expect(response.statusCode).toBe(200);
            expect(response.json()).toEqual({ result: ['attic'] });
          },
        );

        it(
          'fills the schema defaults for empty args',
          async () => {
            const { api: server } = await start();
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/queries',
              payload: { 'rooms:on-floor': {} },
            });
            expect(response.json()).toEqual({ result: ['cellar'] });
          },
        );

        it(
          'answers { result: null } when select returns undefined',
          async () => {
            const { api: server } = await start();
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/queries',
              payload: { 'rooms:floor-of': { name: 'roof' } },
            });
            expect(response.statusCode).toBe(200);
            expect(response.json()).toEqual({ result: null });
          },
        );

        it(
          'unknown query → 404',
          async () => {
            const { api: server } = await start();
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/queries',
              payload: { 'rooms:nope': {} },
            });
            expect(response.statusCode).toBe(404);
            expect(response.json()).toMatchObject({
              error: {
                name: 'UnknownQueryError',
                code: 'unknown_query',
                message: 'Unknown query: \'rooms:nope\'',
              },
            });
          },
        );

        it(
          'args that do not fit → 400 with the issue at the field',
          async () => {
            const { api: server } = await start();
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/queries',
              payload: { 'rooms:on-floor': { floor: 'ground' } },
            });
            expect(response.statusCode).toBe(400);
            const body = response.json() as { error: { name: string;
              issues: { in: string;
                path: string[]; }[]; }; };
            expect(body.error.name).toBe('InvalidQueryArgsError');
            expect(body.error.issues).toMatchObject([
              {
                in: 'body',
                path: ['floor'],
              },
            ]);
          },
        );

        it.each([
          [
            'two queries in one body',
            {
              'rooms:on-floor': {},
              'rooms:floor-of': { name: 'attic' },
            },
          ],
          [
            'args that are not an object',
            { 'rooms:on-floor': 3 },
          ],
          [
            'an empty body object',
            {},
          ],
        ])(
          '%s → 400',
          async (
            _label,
            payload,
          ) => {
            const { api: server } = await start();
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/queries',
              payload,
            });
            expect(response.statusCode).toBe(400);
            expect(response.json()).toMatchObject({ error: { name: 'MalformedQueryError' } });
          },
        );

        it(
          'a …NotFoundError thrown by select → 404',
          async () => {
            const { api: server } = await start();
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/queries',
              payload: { 'rooms:require': { name: 'roof' } },
            });
            expect(response.statusCode).toBe(404);
            expect(response.json()).toMatchObject({
              error: {
                name: 'RoomNotFoundError',
                message: 'No room \'roof\'',
              },
            });
          },
        );
      },
    );

    it(
      'GET /queries lists name, slices and the JSON Schema of the args',
      async () => {
        const { api: server } = await start();
        const response = await server.inject({
          method: 'GET',
          url: '/api/v1/queries',
        });
        expect(response.statusCode).toBe(200);
        const body = response.json() as { name: string;
          slices: string[];
          schema: { properties: Record<string, unknown> }; }[];
        expect(body.map((query) => query.name)).toEqual([
          'rooms:on-floor',
          'rooms:floor-of',
          'rooms:require',
          'rooms:door-codes',
        ]);
        expect(body[0]).toMatchObject({
          slices: ['rooms'],
          schema: {
            type: 'object',
            properties: { floor: { type: 'integer' } },
          },
        });
      },
    );

    describe(
      'with auth on',
      () => {
        it(
          'no credentials from a remote address → 401 on both routes',
          async () => {
            const { api: server } = await start(true);
            const read = await server.inject({
              method: 'POST',
              url: '/api/v1/queries',
              payload: { 'rooms:on-floor': {} },
              remoteAddress: REMOTE,
            });
            const list = await server.inject({
              method: 'GET',
              url: '/api/v1/queries',
              remoteAddress: REMOTE,
            });
            expect(read.statusCode).toBe(401);
            expect(list.statusCode).toBe(401);
          },
        );

        it(
          'a viewer reads a query without a readRole',
          async () => {
            const made = await start(true);
            const token = await pair(
              made.harness,
              'viewer',
            );
            const response = await made.api.inject({
              method: 'POST',
              url: '/api/v1/queries',
              payload: { 'rooms:on-floor': {} },
              headers: bearer(token),
              remoteAddress: REMOTE,
            });
            expect(response.statusCode).toBe(200);
          },
        );

        it(
          'the query\'s readRole decides: operator → 403, admin → 200',
          async () => {
            const made = await start(true);
            const operator = await pair(
              made.harness,
              'operator',
            );
            const admin = await pair(
              made.harness,
              'admin',
            );
            const forbidden = await made.api.inject({
              method: 'POST',
              url: '/api/v1/queries',
              payload: { 'rooms:door-codes': {} },
              headers: bearer(operator),
              remoteAddress: REMOTE,
            });
            const allowed = await made.api.inject({
              method: 'POST',
              url: '/api/v1/queries',
              payload: { 'rooms:door-codes': {} },
              headers: bearer(admin),
              remoteAddress: REMOTE,
            });
            expect(forbidden.statusCode).toBe(403);
            expect(allowed.statusCode).toBe(200);
            expect(allowed.json()).toEqual({ result: { attic: '4711' } });
          },
        );

        it(
          'the listing holds only the queries the caller may read',
          async () => {
            const made = await start(true);
            const viewer = await pair(
              made.harness,
              'viewer',
            );
            const admin = await pair(
              made.harness,
              'admin',
            );
            const names = async (token: string): Promise<string[]> => {
              const response = await made.api.inject({
                method: 'GET',
                url: '/api/v1/queries',
                headers: bearer(token),
                remoteAddress: REMOTE,
              });
              return (response.json() as { name: string }[]).map((query) => query.name);
            };
            expect(await names(viewer)).not.toContain('rooms:door-codes');
            expect(await names(viewer)).toContain('rooms:on-floor');
            expect(await names(admin)).toContain('rooms:door-codes');
          },
        );
      },
    );
  },
);
