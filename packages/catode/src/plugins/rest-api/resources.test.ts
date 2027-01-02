import {
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';
import { patchSchema } from '@/core/patch';
import type { Plugin } from '@/core/plugin';
import type {
  CollectionDescription,
  CollectionResource,
  ResourceDescription,
} from '@/core/resource';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { z } from '@/core/zod';
import { plugin as authPlugin } from '@/plugins/auth';
import { pairAccessClient } from '@/test-fixtures/pairAccessClient';
import { buildServer } from './runtime';

const REMOTE = '203.0.113.5';

type Api = Awaited<ReturnType<typeof buildServer>>;
type Room = z.infer<typeof roomSchema>;

const roomSchema = z.object({
  name: z.string().min(1)
    .meta({ title: 'Name' }),
  note: z.string().meta({ contentMediaType: 'text/css' })
    .optional(),
  open: z.boolean().default(true),
});
const roomPatchSchema = patchSchema(
  roomSchema,
  'name',
);

const roomsResource: CollectionResource = {
  name: 'rooms',
  slice: 'rooms',
  key: 'name',
  description: 'Rooms of the building',
  commands: {
    create: 'rooms:create',
    update: 'rooms:update',
    delete: 'rooms:delete',
  },
  actions: {
    ring: 'rooms:ring',
    lock: 'rooms:lock',
  },
  page: {
    label: 'Rooms',
    noun: 'room',
    icon: 'meeting_room',
    text: 'note',
    badges: ['floor'],
  },
};

function roomsPlugin(resource: CollectionResource = roomsResource): Plugin {
  return {
    name: 'rooms',
    resources: [
      resource,
      {
        kind: 'singleton',
        name: 'building',
        slice: 'rooms',
      },
    ],
    onRegister(context) {
      const rooms: Record<string, Room> = {};
      context.store.register({
        name: 'rooms',
        initialState: rooms,
        persistent: false,
        reducer: () => ({ ...rooms }),
      });
      const changed = (): void => {
        context.bus.emit(
          'rooms:changed',
          {},
        );
      };
      context.commands.register({
        name: 'rooms:create',
        schema: roomSchema,
        handler: (room) => {
          rooms[room.name] = room;
          changed();
        },
      });
      context.commands.register({
        name: 'rooms:update',
        schema: z.object({
          name: z.string(),
          patch: roomPatchSchema,
        }),
        handler: () => undefined,
      });
      context.commands.register({
        name: 'rooms:delete',
        schema: z.object({ name: z.string() }),
        handler: ({ name }) => {
          delete rooms[name];
          changed();
        },
      });
      context.commands.register({
        name: 'rooms:ring',
        description: 'Ring the bell of the room',
        schema: z.object({ name: z.string() }),
        handler: ({ name }) => ({ rang: name }),
      });
      context.commands.register({
        name: 'rooms:book',
        schema: z.object({
          name: z.string(),
          until: z.string(),
        }),
        handler: () => undefined,
      });
      context.commands.register({
        name: 'rooms:sweep',
        schema: z.object({ room: z.string() }),
        handler: ({ room }) => ({ swept: room }),
      });
      context.commands.register({
        name: 'rooms:air',
        schema: z.object({
          name: z.string(),
          minutes: z.number().default(10),
          note: z.string().optional(),
        }),
        handler: ({ minutes }) => ({ minutes }),
      });
      context.commands.register({
        name: 'rooms:lock',
        requiredRole: 'admin',
        schema: z.object({ name: z.string() }),
        handler: () => undefined,
      });
      context.queries.register({
        name: 'rooms:seats',
        description: 'How many people the room holds',
        slices: ['rooms'],
        schema: z.object({ name: z.string() }),
        select: (
          state: { rooms: Record<string, Room> },
          { name },
        ) => (name === 'cellar' ? undefined : name.length),
      });
      context.queries.register({
        name: 'rooms:code',
        readRole: 'operator',
        slices: ['rooms'],
        schema: z.object({ room: z.string() }),
        select: (
          state: { rooms: Record<string, Room> },
          { room },
        ) => ({ door: `${room}-1234` }),
      });
      context.queries.register({
        name: 'rooms:distance',
        slices: ['rooms'],
        schema: z.object({
          name: z.string(),
          from: z.string(),
        }),
        select: () => 0,
      });
    },
  };
}

const config = {
  host: '127.0.0.1',
  port: 0,
  cors: false,
  trustProxy: [],
};

describe(
  'rest-api resources',
  () => {
    let harness: TestHarness | undefined;
    let api: Api | undefined;

    afterEach(async () => {
      await api?.close();
      await harness?.cleanup();
      api = undefined;
      harness = undefined;
    });

    async function start(options: {
      auth?: boolean;
      resource?: CollectionResource;
    } = {}): Promise<Api> {
      const rooms = roomsPlugin(options.resource);
      harness = await createTestHarness({
        prefix: 'catode-restapi-resources-',
        plugins: [
          rooms,
          authPlugin,
        ],
        ...(options.auth === true ? { configRaw: { auth: { enabled: true } } } : {}),
      });
      await rooms.onRegister?.(harness.pluginContextFor('rooms'));
      await authPlugin.onRegister?.(harness.pluginContextFor('auth'));
      api = await buildServer(
        harness.pluginContextFor('rest-api'),
        config,
      );
      return api;
    }

    async function listing(
      server: Api,
      token?: string,
    ): Promise<ResourceDescription[]> {
      const response = await server.inject({
        method: 'GET',
        url: '/api/v1/resources',
        remoteAddress: REMOTE,
        ...(token === undefined ? {} : { headers: { authorization: `Bearer ${token}` } }),
      });
      expect(response.statusCode).toBe(200);
      return response.json();
    }

    const roomsOf = (resources: ResourceDescription[]): CollectionDescription => {
      const rooms = resources.find((resource) => resource.name === 'rooms');
      expect(rooms?.kind).toBe('collection');
      return rooms as CollectionDescription;
    };

    describe(
      'GET /resources',
      () => {
        it(
          'lists a collection with its plugin, key, operations, actions and page',
          async () => {
            const rooms = roomsOf(await listing(await start()));
            expect(rooms).toMatchObject({
              name: 'rooms',
              plugin: 'rooms',
              slice: 'rooms',
              kind: 'collection',
              key: 'name',
              description: 'Rooms of the building',
              delete: { force: false },
              actions: [
                {
                  name: 'ring',
                  description: 'Ring the bell of the room',
                },
                { name: 'lock' },
              ],
              page: {
                label: 'Rooms',
                noun: 'room',
                icon: 'meeting_room',
                text: 'note',
                badges: ['floor'],
              },
            });
          },
        );

        it(
          'gives the JSON Schema of what a caller sends to create an entry, annotations included',
          async () => {
            const rooms = roomsOf(await listing(await start()));
            expect(rooms.create?.schema).toMatchObject({
              type: 'object',
              required: ['name'],
              properties: {
                name: {
                  type: 'string',
                  title: 'Name',
                },
                note: {
                  type: 'string',
                  contentMediaType: 'text/css',
                },
                open: {
                  type: 'boolean',
                  default: true,
                },
              },
            });
          },
        );

        it(
          'gives the JSON Schema of the patch, not of the update command\'s arguments',
          async () => {
            const rooms = roomsOf(await listing(await start()));
            const schema = rooms.update?.schema as { properties: Record<string, unknown> };
            expect(Object.keys(schema.properties)).toEqual([
              'note',
              'open',
            ]);
          },
        );

        it(
          'lists a singleton with its kind and nothing a collection has',
          async () => {
            const resources = await listing(await start());
            expect(resources.find((resource) => resource.name === 'building')).toEqual({
              name: 'building',
              plugin: 'rooms',
              slice: 'rooms',
              kind: 'singleton',
            });
          },
        );

        it(
          'leaves out an operation the resource does not have',
          async () => {
            const rooms = roomsOf(await listing(await start({
              resource: {
                name: 'rooms',
                slice: 'rooms',
                key: 'name',
                commands: { delete: 'rooms:delete' },
              },
            })));
            expect(rooms).not.toHaveProperty('create');
            expect(rooms).not.toHaveProperty('update');
            expect(rooms).not.toHaveProperty('page');
            expect(rooms.delete).toEqual({ force: false });
            expect(rooms.actions).toEqual([]);
          },
        );

        it(
          'leaves out every operation a viewer may not run',
          async () => {
            const server = await start({ auth: true });
            const token = await pairAccessClient(
              harness as TestHarness,
              'viewer',
            );
            const rooms = roomsOf(await listing(
              server,
              token,
            ));
            expect(rooms).not.toHaveProperty('create');
            expect(rooms).not.toHaveProperty('update');
            expect(rooms).not.toHaveProperty('delete');
            expect(rooms.actions).toEqual([]);
            expect(rooms.page?.label).toBe('Rooms');
          },
        );

        it(
          'gives an operator the operations and leaves out the action that needs an admin',
          async () => {
            const server = await start({ auth: true });
            const token = await pairAccessClient(
              harness as TestHarness,
              'operator',
            );
            const rooms = roomsOf(await listing(
              server,
              token,
            ));
            expect(rooms.create).toBeDefined();
            expect(rooms.update).toBeDefined();
            expect(rooms.delete).toBeDefined();
            expect(rooms.actions.map((action) => action.name)).toEqual(['ring']);
          },
        );

        it(
          'leaves out a resource the caller may not read',
          async () => {
            const server = await start({
              auth: true,
              resource: {
                ...roomsResource,
                readRole: 'admin',
              },
            });
            const operator = await pairAccessClient(
              harness as TestHarness,
              'operator',
            );
            const names = (await listing(
              server,
              operator,
            )).map((resource) => resource.name);
            expect(names).toEqual(['building']);
          },
        );

        it(
          'answers 401 without credentials when authentication is on',
          async () => {
            const server = await start({ auth: true });
            const response = await server.inject({
              method: 'GET',
              url: '/api/v1/resources',
              remoteAddress: REMOTE,
            });
            expect(response.statusCode).toBe(401);
          },
        );
      },
    );

    describe(
      'an action',
      () => {
        it(
          'is a POST under the entry that runs the command with the key and answers with its result',
          async () => {
            const server = await start();
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/rooms/attic/ring',
            });
            expect(response.statusCode).toBe(200);
            expect(response.json()).toEqual({
              ok: true,
              result: { rang: 'attic' },
            });
          },
        );

        it(
          'answers { ok: true } and nothing else for a command without a result',
          async () => {
            const server = await start();
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/rooms/attic/lock',
            });
            expect(response.json()).toEqual({ ok: true });
          },
        );

        it(
          'needs the role of its command',
          async () => {
            const server = await start({ auth: true });
            const token = await pairAccessClient(
              harness as TestHarness,
              'operator',
            );
            const call = (action: string) => server.inject({
              method: 'POST',
              url: `/api/v1/rooms/attic/${action}`,
              headers: { authorization: `Bearer ${token}` },
              remoteAddress: REMOTE,
            });
            expect((await call('ring')).statusCode).toBe(200);
            expect((await call('lock')).statusCode).toBe(403);
          },
        );

        it.each([
          [
            'form data',
            'application/x-www-form-urlencoded',
            'a=b',
          ],
          [
            'XML',
            'application/xml',
            '<ring/>',
          ],
          [
            'bytes',
            'application/octet-stream',
            Buffer.from([
              0,
              255,
              7,
            ]),
          ],
          [
            'JSON under a type of its own',
            'application/cloudevents+json',
            '{"type":"ring"}',
          ],
          [
            'JSON',
            'application/json',
            '{"name":"cellar"}',
          ],
          [
            'text that is not the JSON its type promises',
            'application/json',
            '{not json',
          ],
          [
            'more text than a parsed body may have',
            'text/plain',
            'x'.repeat(1_500_000),
          ],
          [
            'a body without a type',
            undefined,
            'ring',
          ],
        ])(
          'runs the command for the key in the URL whatever the body: %s',
          async (
            _case,
            contentType,
            payload,
          ) => {
            const server = await start();
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/rooms/attic/ring',
              ...(contentType === undefined ? {} : { headers: { 'content-type': contentType } }),
              payload,
            });
            expect(response.statusCode).toBe(200);
            expect(response.json()).toEqual({
              ok: true,
              result: { rang: 'attic' },
            });
          },
        );

        it(
          'refuses a caller without credentials as before, whatever the body',
          async () => {
            const server = await start({ auth: true });
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/rooms/attic/ring',
              headers: { 'content-type': 'application/x-www-form-urlencoded' },
              payload: 'a=b',
              remoteAddress: REMOTE,
            });
            expect(response.statusCode).toBe(401);
          },
        );

        it(
          'leaves the routes that read a body as they were',
          async () => {
            const server = await start();
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/rooms',
              headers: { 'content-type': 'application/x-www-form-urlencoded' },
              payload: 'name=cellar',
            });
            expect(response.statusCode).toBe(415);
          },
        );

        it(
          'that is not declared is a 404',
          async () => {
            const server = await start();
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/rooms/attic/paint',
            });
            expect(response.statusCode).toBe(404);
          },
        );

        it.each([
          'list',
          'get',
          'create',
          'update',
          'delete',
          'Ring',
          'ring bell',
          '',
        ])(
          'named %j stops the start and names the plugin',
          async (action) => {
            await expect(start({
              resource: {
                ...roomsResource,
                actions: { [action]: 'rooms:ring' },
              },
            })).rejects.toMatchObject({
              name: 'ResourceActionInvalidError',
              metadata: {
                plugin: 'rooms',
                resource: 'rooms',
                action,
              },
            });
          },
        );

        it(
          'whose command needs more than the key stops the start and names the plugin',
          async () => {
            await expect(start({
              resource: {
                ...roomsResource,
                actions: { book: 'rooms:book' },
              },
            })).rejects.toMatchObject({
              name: 'ResourceCommandInvalidError',
              message: expect.stringContaining('cannot be called with the entry\'s name alone') as string,
              metadata: {
                plugin: 'rooms',
                resource: 'rooms',
                action: 'book',
                command: 'rooms:book',
              },
            });
          },
        );

        it(
          'whose command names the key differently gets it as the one argument that command requires',
          async () => {
            const server = await start({
              resource: {
                ...roomsResource,
                actions: { sweep: 'rooms:sweep' },
              },
            });
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/rooms/attic/sweep',
            });
            expect(response.json()).toEqual({
              ok: true,
              result: { swept: 'attic' },
            });
            const listed = (await server.inject({ url: '/api/v1/resources' })).json() as ResourceDescription[];
            expect(listed.find(({ name }) => name === 'rooms')).toMatchObject({ actions: [{ name: 'sweep' }] });
          },
        );

        it(
          'may have a command with further arguments when each can be left out',
          async () => {
            const server = await start({
              resource: {
                ...roomsResource,
                actions: { air: 'rooms:air' },
              },
            });
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/rooms/attic/air',
            });
            expect(response.json()).toEqual({
              ok: true,
              result: { minutes: 10 },
            });
          },
        );

        it(
          'whose command is not registered stops the start and names the plugin',
          async () => {
            await expect(start({
              resource: {
                ...roomsResource,
                actions: { paint: 'rooms:paint' },
              },
            })).rejects.toMatchObject({
              name: 'ResourceCommandMissingError',
              metadata: {
                plugin: 'rooms',
                action: 'paint',
                command: 'rooms:paint',
              },
            });
          },
        );
      },
    );

    describe(
      'the body of a create and of an update',
      () => {
        it(
          'is checked in the route against what the create command takes',
          async () => {
            const server = await start();
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/rooms',
              payload: { open: 'yes' },
            });
            expect(response.statusCode).toBe(400);
            expect(response.json()).toMatchObject({
              error: {
                code: 'invalid_request',
                issues: [
                  {
                    in: 'body',
                    path: ['name'],
                    message: 'Required',
                  },
                  {
                    in: 'body',
                    path: ['open'],
                  },
                ],
              },
            });
          },
        );

        it(
          'refuses a field the create command does not take, instead of dropping it',
          async () => {
            const server = await start();
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/rooms',
              payload: {
                name: 'attic',
                nots: 'under the roof',
              },
            });
            expect(response.statusCode).toBe(400);
            expect(response.json()).toMatchObject({
              error: {
                code: 'invalid_request',
                message: 'Unknown key: \'nots\'',
                issues: [
                  {
                    in: 'body',
                    path: [],
                    message: 'Unknown key: \'nots\'',
                  },
                ],
              },
            });
            const list = await server.inject({
              method: 'GET',
              url: '/api/v1/rooms',
            });
            expect(list.json()).toEqual([]);
          },
        );

        it(
          'refuses a field a patch does not take',
          async () => {
            const server = await start();
            const response = await server.inject({
              method: 'PATCH',
              url: '/api/v1/rooms/attic',
              payload: { opn: false },
            });
            expect(response.statusCode).toBe(400);
            expect(response.json()).toMatchObject({
              error: {
                code: 'invalid_request',
                issues: [
                  {
                    in: 'body',
                    path: [],
                    message: 'Unknown key: \'opn\'',
                  },
                ],
              },
            });
          },
        );

        it(
          'refuses an undeclared argument of a command sent to POST /commands, with the place it is in',
          async () => {
            const server = await start();
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/commands',
              payload: {
                'rooms:update': {
                  name: 'attic',
                  patch: { opn: false },
                },
              },
            });
            expect(response.statusCode).toBe(400);
            expect(response.json()).toMatchObject({
              error: {
                code: 'invalid_command_args',
                message: 'Invalid args for command \'rooms:update\': patch: Unknown key: \'opn\'',
                issues: [
                  {
                    in: 'body',
                    path: ['patch'],
                    message: 'Unknown key: \'opn\'',
                  },
                ],
              },
            });
          },
        );

        it(
          'is checked in the route against the patch of the update command, so an issue names the field as the caller sent it',
          async () => {
            const server = await start();
            const response = await server.inject({
              method: 'PATCH',
              url: '/api/v1/rooms/attic',
              payload: { open: 'yes' },
            });
            expect(response.statusCode).toBe(400);
            expect(response.json()).toMatchObject({
              error: {
                code: 'invalid_request',
                issues: [
                  {
                    in: 'body',
                    path: ['open'],
                  },
                ],
              },
            });
          },
        );

        it(
          'is checked against the descriptor\'s own schema when it states one',
          async () => {
            const server = await start({
              resource: {
                ...roomsResource,
                bodySchema: { create: z.object({ name: z.string().min(3) }) },
              },
            });
            const response = await server.inject({
              method: 'POST',
              url: '/api/v1/rooms',
              payload: { name: 'ab' },
            });
            expect(response.json()).toMatchObject({
              error: {
                code: 'invalid_request',
                issues: [{ path: ['name'] }],
              },
            });
            expect(roomsOf(await listing(server)).create?.schema).toMatchObject({ properties: { name: { minLength: 3 } } });
          },
        );

        it(
          'cannot be known for an update command that takes no patch, which stops the start and names the plugin',
          async () => {
            await expect(start({
              resource: {
                ...roomsResource,
                commands: {
                  ...roomsResource.commands,
                  update: 'rooms:ring',
                },
              },
            })).rejects.toMatchObject({
              name: 'ResourceCommandInvalidError',
              metadata: {
                plugin: 'rooms',
                resource: 'rooms',
                command: 'rooms:ring',
              },
            });
          },
        );
      },
    );

    describe(
      'computed fields',
      () => {
        const computedResource: CollectionResource = {
          ...roomsResource,
          computed: {
            seats: 'rooms:seats',
            code: 'rooms:code',
          },
        };

        async function request(
          server: Api,
          method: 'GET' | 'POST' | 'PATCH',
          url: string,
          options: { token?: string;
            payload?: Record<string, unknown>; } = {},
        ) {
          return server.inject({
            method,
            url: `/api/v1${url}`,
            remoteAddress: REMOTE,
            ...(options.payload === undefined ? {} : { payload: options.payload }),
            ...(options.token === undefined ? {} : { headers: { authorization: `Bearer ${options.token}` } }),
          });
        }

        it(
          'are part of an entry that is read, each the answer of its query for that entry',
          async () => {
            const server = await start({ resource: computedResource });
            await request(
              server,
              'POST',
              '/rooms',
              { payload: { name: 'attic' } },
            );
            const one = await request(
              server,
              'GET',
              '/rooms/attic',
            );
            expect(one.json()).toEqual({
              name: 'attic',
              open: true,
              seats: 5,
              code: { door: 'attic-1234' },
            });
            const all = await request(
              server,
              'GET',
              '/rooms',
            );
            expect(all.json()).toEqual([one.json()]);
          },
        );

        it(
          'are part of the answer to a create and to an update',
          async () => {
            const server = await start({ resource: computedResource });
            const created = await request(
              server,
              'POST',
              '/rooms',
              { payload: { name: 'attic' } },
            );
            expect(created.statusCode).toBe(201);
            expect(created.json()).toMatchObject({
              name: 'attic',
              seats: 5,
            });
            const updated = await request(
              server,
              'PATCH',
              '/rooms/attic',
              { payload: { open: false } },
            );
            expect(updated.statusCode).toBe(200);
            expect(updated.json()).toMatchObject({
              name: 'attic',
              seats: 5,
            });
          },
        );

        it(
          'are left out when the query answers nothing, and are not stored',
          async () => {
            const server = await start({ resource: computedResource });
            await request(
              server,
              'POST',
              '/rooms',
              { payload: { name: 'cellar' } },
            );
            const response = await request(
              server,
              'GET',
              '/rooms/cellar',
            );
            expect(response.json()).toEqual({
              name: 'cellar',
              open: true,
              code: { door: 'cellar-1234' },
            });
            expect(harness?.store.slice('rooms').get()).toEqual({
              cellar: {
                name: 'cellar',
                open: true,
              },
            });
          },
        );

        it(
          'a caller may not read are left out of its entries and of its listing',
          async () => {
            const server = await start({
              auth: true,
              resource: computedResource,
            });
            if (harness === undefined) {
              throw new Error('no harness');
            }
            const viewer = await pairAccessClient(
              harness,
              'viewer',
            );
            const operator = await pairAccessClient(
              harness,
              'operator',
            );
            await request(
              server,
              'POST',
              '/rooms',
              {
                token: operator,
                payload: { name: 'attic' },
              },
            );

            const asViewer = await request(
              server,
              'GET',
              '/rooms',
              { token: viewer },
            );
            expect(asViewer.json()).toEqual([
              {
                name: 'attic',
                open: true,
                seats: 5,
              },
            ]);
            const asOperator = await request(
              server,
              'GET',
              '/rooms/attic',
              { token: operator },
            );
            expect(asOperator.json()).toMatchObject({
              seats: 5,
              code: { door: 'attic-1234' },
            });

            expect(roomsOf(await listing(
              server,
              viewer,
            )).computed).toEqual([
              {
                name: 'seats',
                description: 'How many people the room holds',
                slices: ['rooms'],
              },
            ]);
            expect(roomsOf(await listing(
              server,
              operator,
            )).computed.map((field) => field.name)).toEqual([
              'seats',
              'code',
            ]);
          },
        );

        it(
          'are an empty list in the listing of a collection that declares none',
          async () => {
            expect(roomsOf(await listing(await start())).computed).toEqual([]);
          },
        );

        it(
          'cannot be sent: a create with one is refused',
          async () => {
            const server = await start({ resource: computedResource });
            const response = await request(
              server,
              'POST',
              '/rooms',
              {
                payload: {
                  name: 'attic',
                  seats: 40,
                },
              },
            );
            expect(response.statusCode).toBe(400);
          },
        );

        it.each([
          [
            'whose query is not registered',
            'seats',
            'rooms:chairs',
            'ResourceQueryMissingError',
          ],
          [
            'whose query needs more than the key',
            'distance',
            'rooms:distance',
            'ResourceQueryInvalidError',
          ],
          [
            'named like the key',
            'name',
            'rooms:seats',
            'ResourceComputedInvalidError',
          ],
          [
            'named like a field an entry is created with',
            'note',
            'rooms:seats',
            'ResourceComputedInvalidError',
          ],
        ])(
          '%s stop the start and name the plugin',
          async (
            _case,
            field,
            query,
            name,
          ) => {
            await expect(start({
              resource: {
                ...roomsResource,
                computed: { [field]: query },
              },
            })).rejects.toMatchObject({
              name,
              metadata: {
                plugin: 'rooms',
                resource: 'rooms',
                field,
                query,
              },
            });
          },
        );
      },
    );
  },
);
