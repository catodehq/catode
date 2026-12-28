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
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { z } from '@/core/zod';
import { restApiPlugin } from './restApiPlugin';
import { buildServer } from './runtime';

describe(
  'catode command',
  () => {
    let harness: TestHarness;
    let api: Awaited<ReturnType<typeof buildServer>>;
    let port: number;
    let exitCodeBefore: typeof process.exitCode;
    let out: string;
    let err: string;
    let painted: string[];

    beforeEach(async () => {
      harness = await createTestHarness({ prefix: 'catode-command-tool-' });
      painted = [];
      harness.commands.register({
        name: 'walls:paint',
        schema: z.object({ colour: z.string().default('white') }),
        handler: ({ colour }) => {
          painted.push(colour);
        },
      });
      harness.commands.register({
        name: 'walls:count',
        schema: z.object({}),
        handler: () => ({ walls: 4 }),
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

    const command = (...args: string[]): Promise<void> => runCli({
      argv: [
        'command',
        ...args,
        '--rest-api.port',
        String(port),
      ],
      plugins: [restApiPlugin],
    });

    it(
      'runs the command with its args and prints ok',
      async () => {
        await command(
          'walls:paint',
          '{"colour":"red"}',
        );
        expect(err).toBe('');
        expect(out).toBe('ok\n');
        expect(painted).toEqual(['red']);
        expect(process.exitCode).toBeUndefined();
      },
    );

    it(
      'runs with no args when none are given',
      async () => {
        await command('walls:paint');
        expect(painted).toEqual(['white']);
      },
    );

    it(
      'prints what the command returns as YAML, or as JSON with --json',
      async () => {
        await command('walls:count');
        expect(out).toBe('walls: 4\n');
        out = '';
        await command(
          'walls:count',
          '--json',
        );
        expect(JSON.parse(out)).toEqual({ walls: 4 });
      },
    );

    it(
      'reports the gateway\'s error and exits 1',
      async () => {
        await command('walls:nope');
        expect(out).toBe('');
        expect(err).toBe('error: Unknown command: \'walls:nope\'\n');
        expect(process.exitCode).toBe(1);
      },
    );

    it(
      'refuses args that are not a JSON object, without a request',
      async () => {
        await command(
          'walls:paint',
          '"red"',
        );
        expect(err).toBe('error: args must be a JSON object\n');
        expect(painted).toEqual([]);
        expect(process.exitCode).toBe(1);
      },
    );
  },
);
