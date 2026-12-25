import type { AddressInfo } from 'node:net';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { runCli } from '@/cli';
import { createReducer } from '@/core/storage';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { z } from '@/core/zod';
import { restApiPlugin } from './restApiPlugin';
import { buildServer } from './runtime';

type RoomsState = Record<string, { floor: number }>;

describe(
  'catode query',
  () => {
    let harness: TestHarness;
    let api: Awaited<ReturnType<typeof buildServer>>;
    let port: number;
    let exitCodeBefore: typeof process.exitCode;
    let out: string;
    let err: string;

    beforeEach(async () => {
      harness = await createTestHarness({ prefix: 'catode-query-tool-' });
      harness.store.register<RoomsState>({
        name: 'rooms',
        initialState: {
          attic: { floor: 3 },
          cellar: { floor: 0 },
        },
        persistent: false,
        reducer: createReducer<RoomsState>({}),
      });
      harness.queries.register({
        name: 'rooms:on-floor',
        slices: ['rooms'],
        schema: z.object({ floor: z.number().int().default(0) }),
        select: (
          { rooms }: { rooms: RoomsState },
          { floor },
        ) => Object.keys(rooms).filter((name) => rooms[name]!.floor === floor),
      });
      harness.queries.register({
        name: 'rooms:floor-of',
        slices: ['rooms'],
        schema: z.object({ name: z.string() }),
        select: (
          { rooms }: { rooms: RoomsState },
          { name },
        ) => rooms[name]?.floor,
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
      await api.listen({
        host: '127.0.0.1',
        port: 0,
      });
      port = (api.server.address() as AddressInfo).port;

      exitCodeBefore = process.exitCode;
      process.exitCode = undefined;
      out = '';
      err = '';
      vi.spyOn(
        process.stdout,
        'write',
      ).mockImplementation((chunk) => {
        out += String(chunk);
        return true;
      });
      vi.spyOn(
        process.stderr,
        'write',
      ).mockImplementation((chunk) => {
        err += String(chunk);
        return true;
      });
    });

    afterEach(async () => {
      vi.restoreAllMocks();
      process.exitCode = exitCodeBefore;
      await api.close();
      await harness.cleanup();
    });

    const query = (...args: string[]): Promise<void> => runCli({
      argv: [
        'query',
        ...args,
        '--rest-api.port',
        String(port),
      ],
      plugins: [restApiPlugin],
    });

    it(
      'prints the result as YAML',
      async () => {
        await query(
          'rooms:on-floor',
          '{"floor":3}',
        );
        expect(err).toBe('');
        expect(out).toBe('- attic\n');
        expect(process.exitCode).toBeUndefined();
      },
    );

    it(
      'reads with no args when none are given',
      async () => {
        await query('rooms:on-floor');
        expect(out).toBe('- cellar\n');
      },
    );

    it(
      'prints JSON with --json',
      async () => {
        await query(
          'rooms:on-floor',
          '{"floor":3}',
          '--json',
        );
        expect(JSON.parse(out)).toEqual(['attic']);
      },
    );

    it(
      'prints null for a query that found nothing',
      async () => {
        await query(
          'rooms:floor-of',
          '{"name":"roof"}',
        );
        expect(out).toBe('null\n');
        expect(process.exitCode).toBeUndefined();
      },
    );

    it(
      'lists the queries when no name is given',
      async () => {
        await query('--json');
        expect((JSON.parse(out) as { name: string }[]).map((entry) => entry.name)).toEqual([
          'rooms:on-floor',
          'rooms:floor-of',
        ]);
      },
    );

    it(
      'reports the gateway\'s error and exits 1',
      async () => {
        await query('rooms:nope');
        expect(out).toBe('');
        expect(err).toBe('error: Unknown query: \'rooms:nope\'\n');
        expect(process.exitCode).toBe(1);
      },
    );

    it(
      'refuses args that are not a JSON object, without a request',
      async () => {
        await query(
          'rooms:on-floor',
          '[3]',
        );
        expect(err).toBe('error: args must be a JSON object\n');
        expect(process.exitCode).toBe(1);
      },
    );
  },
);
