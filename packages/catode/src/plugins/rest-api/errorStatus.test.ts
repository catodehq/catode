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
import type { ErrorName } from '@/lib/errors';
import { buildServer } from './runtime';

type Api = Awaited<ReturnType<typeof buildServer>>;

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
        schema: z.object({ name: z.string() }),
        handler: ({ name }) => {
          throw context.createError({
            name: name as ErrorName,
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

    it.each([
      [
        'DeskNotFoundError',
        404,
        'desk_not_found',
      ],
      [
        'DeskUnauthorizedError',
        401,
        'desk_unauthorized',
      ],
      [
        'DeskForbiddenError',
        403,
        'desk_forbidden',
      ],
      [
        'DeskAlreadyExistsError',
        409,
        'desk_already_exists',
      ],
      [
        'DeskConflictError',
        409,
        'desk_conflict',
      ],
      [
        'DeskInvalidError',
        400,
        'desk_invalid',
      ],
      [
        'DeskClosedError',
        500,
        'desk_closed',
      ],
    ])(
      '%s answers %i',
      async (
        name,
        statusCode,
        code,
      ) => {
        const response = await api.inject({
          method: 'POST',
          url: '/api/v1/commands',
          payload: { 'desks:fail': { name } },
        });
        expect(response.statusCode).toBe(statusCode);
        expect(response.json()).toEqual({
          error: {
            name,
            code,
            message: 'no',
            statusCode,
          },
        });
      },
    );
  },
);
