import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { z } from '@/core/zod';
import type {
  ErrorKind,
  ErrorName,
} from '@/lib/errors';
import { buildServer } from './runtime';

type Api = Awaited<ReturnType<typeof buildServer>>;

const STATUS: Record<ErrorKind, number> = {
  'not-found': 404,
  conflict: 409,
  invalid: 400,
  forbidden: 403,
  unauthorized: 401,
};

describe(
  'rest-api, the status of an error a command throws',
  () => {
    let harness: TestHarness;
    let api: Api;

    beforeEach(async () => {
      harness = await createTestHarness({ prefix: 'catode-restapi-status-' });
      const context = harness.pluginContextFor('desks');
      context.commands.register({
        name: 'desks:fail',
        schema: z.object({
          name: z.string(),
          kind: z.custom<ErrorKind>().optional(),
        }),
        handler: ({
          name,
          kind,
        }) => {
          throw context.createError({
            name: name as ErrorName,
            ...(kind === undefined ? {} : { kind }),
            message: 'no',
          });
        },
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
    });

    afterEach(async () => {
      await api.close();
      await harness.cleanup();
    });

    const fail = (args: {
      name: string;
      kind?: ErrorKind;
    }) => api.inject({
      method: 'POST',
      url: '/api/v1/commands',
      payload: { 'desks:fail': args },
    });

    it.each(Object.entries(STATUS) as [ErrorKind, number][])(
      'answers a %s error with %i, and takes the code from the name',
      async (
        kind,
        status,
      ) => {
        const response = await fail({
          name: 'DeskTakenError',
          kind,
        });
        expect(response.statusCode).toBe(status);
        expect(response.json()).toMatchObject({
          error: {
            name: 'DeskTakenError',
            code: 'desk_taken',
            statusCode: status,
          },
        });
      },
    );

    it(
      'answers 500 for an error without a kind, whatever its name says',
      async () => {
        const response = await fail({ name: 'DeskNotFoundError' });
        expect(response.statusCode).toBe(500);
        expect(response.json()).toMatchObject({ error: { code: 'desk_not_found' } });
      },
    );
  },
);
