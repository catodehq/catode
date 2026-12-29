import {
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';
import type { Role } from '@/core/auth';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { z } from '@/core/zod';
import { plugin as authPlugin } from '@/plugins/auth';
import { pairAccessClient } from '@/test-fixtures/pairAccessClient';
import { registerRoomsQueries } from '@/test-fixtures/roomsQueries';
import type { RoomsState } from '@/test-fixtures/roomsQueries';
import { buildServer } from './runtime';

const REMOTE = '203.0.113.5';

type Api = Awaited<ReturnType<typeof buildServer>>;
type InjectResponse = Awaited<ReturnType<Api['inject']>>;

describe(
  'rest-api queries',
  () => {
    let harness: TestHarness;
    let api: Api;

    const start = async (authEnabled = false): Promise<void> => {
      harness = await createTestHarness({
        prefix: 'catode-restapi-queries-',
        plugins: [authPlugin],
        ...(authEnabled ? { configRaw: { auth: { enabled: true } } } : {}),
      });
      await authPlugin.onRegister?.(harness.pluginContextFor('auth'));
      registerRoomsQueries(harness);
      const rooms = harness.pluginContextFor('rooms');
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
              kind: 'not-found',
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
      api = await buildServer(
        harness.pluginContextFor('rest-api'),
        {
          host: '127.0.0.1',
          port: 0,
          cors: false,
          trustProxy: [],
        },
      );
    };

    const as = async (role: Role): Promise<Record<string, string>> => ({
      authorization: `Bearer ${await pairAccessClient(
        harness,
        role,
      )}`,
    });

    const read = (
      payload: Record<string, unknown>,
      headers?: Record<string, string>,
    ): Promise<InjectResponse> => api.inject({
      method: 'POST',
      url: '/api/v1/queries',
      payload,
      ...(headers === undefined ? {} : { headers }),
      remoteAddress: REMOTE,
    });

    const list = (headers?: Record<string, string>): Promise<InjectResponse> => api.inject({
      method: 'GET',
      url: '/api/v1/queries',
      ...(headers === undefined ? {} : { headers }),
      remoteAddress: REMOTE,
    });

    afterEach(async () => {
      await api.close();
      await harness.cleanup();
    });

    describe(
      'POST /queries',
      () => {
        it(
          'answers { result } for { name: args }',
          async () => {
            await start();
            const response = await read({ 'rooms:on-floor': { floor: 3 } });
            expect(response.statusCode).toBe(200);
            expect(response.json()).toEqual({ result: ['attic'] });
          },
        );

        it(
          'fills the schema defaults for empty args',
          async () => {
            await start();
            const response = await read({ 'rooms:on-floor': {} });
            expect(response.json()).toEqual({ result: ['cellar'] });
          },
        );

        it(
          'answers { result: null } when select returns undefined',
          async () => {
            await start();
            const response = await read({ 'rooms:floor-of': { name: 'roof' } });
            expect(response.statusCode).toBe(200);
            expect(response.json()).toEqual({ result: null });
          },
        );

        it(
          'unknown query → 404',
          async () => {
            await start();
            const response = await read({ 'rooms:nope': {} });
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
            await start();
            const response = await read({ 'rooms:on-floor': { floor: 'ground' } });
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
            await start();
            const response = await read(payload);
            expect(response.statusCode).toBe(400);
            expect(response.json()).toMatchObject({ error: { name: 'MalformedQueryError' } });
          },
        );

        it(
          'a not-found error thrown by select → 404',
          async () => {
            await start();
            const response = await read({ 'rooms:require': { name: 'roof' } });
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
        await start();
        const response = await list();
        expect(response.statusCode).toBe(200);
        const body = response.json() as { name: string }[];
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
            await start(true);
            expect((await read({ 'rooms:on-floor': {} })).statusCode).toBe(401);
            expect((await list()).statusCode).toBe(401);
          },
        );

        it(
          'a viewer reads a query without a readRole',
          async () => {
            await start(true);
            const response = await read(
              { 'rooms:on-floor': {} },
              await as('viewer'),
            );
            expect(response.statusCode).toBe(200);
          },
        );

        it(
          'the query\'s readRole decides: operator → 403, admin → 200',
          async () => {
            await start(true);
            const forbidden = await read(
              { 'rooms:door-codes': {} },
              await as('operator'),
            );
            const allowed = await read(
              { 'rooms:door-codes': {} },
              await as('admin'),
            );
            expect(forbidden.statusCode).toBe(403);
            expect(allowed.statusCode).toBe(200);
            expect(allowed.json()).toEqual({ result: { attic: '4711' } });
          },
        );

        it(
          'the listing holds only the queries the caller may read',
          async () => {
            await start(true);
            const names = async (role: Role): Promise<string[]> =>
              ((await list(await as(role))).json() as { name: string }[]).map((query) => query.name);
            const viewer = await names('viewer');
            expect(viewer).toContain('rooms:on-floor');
            expect(viewer).not.toContain('rooms:door-codes');
            expect(await names('admin')).toContain('rooms:door-codes');
          },
        );
      },
    );
  },
);
