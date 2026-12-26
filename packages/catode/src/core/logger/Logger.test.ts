import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { symbols } from 'pino';
import {
  describe,
  expect,
  it,
} from 'vitest';
import { createLogger } from './Logger';

describe(
  'createLogger',
  () => {
    it(
      'returns a pino logger with default level info',
      () => {
        const logger = createLogger();
        expect(logger.level).toBe('info');
        expect(typeof logger.info).toBe('function');
        expect(typeof logger.warn).toBe('function');
        expect(typeof logger.error).toBe('function');
        expect(typeof logger.debug).toBe('function');
      },
    );

    it(
      'respects an explicit level',
      () => {
        const logger = createLogger({ level: 'debug' });
        expect(logger.level).toBe('debug');
      },
    );

    it(
      'child() merges bindings into a new logger',
      () => {
        const logger = createLogger({ level: 'debug' });
        const child = logger.child({ plugin: 'lock' });
        expect(child.bindings()).toEqual({ plugin: 'lock' });
      },
    );

    it(
      'child() inherits the parent level',
      () => {
        const logger = createLogger({ level: 'warn' });
        const child = logger.child({ plugin: 'lock' });
        expect(child.level).toBe('warn');
      },
    );

    it(
      'keeps the message, the stack and the cause of an error logged under `error`',
      () => {
        const logger = createLogger({ level: 'silent' });
        const serialize = (logger as unknown as Record<symbol, Record<string, (value: unknown) => unknown>>)[symbols.serializersSym]?.['error'];
        const error = new Error(
          'outer',
          { cause: new Error('inner') },
        );

        expect(serialize?.(error)).toMatchObject({
          message: 'outer',
          stack: expect.stringContaining('Error: outer') as unknown,
          cause: { message: 'inner' },
        });
      },
    );

    it(
      'lets the process end on SIGTERM when pretty output has nowhere to go',
      async () => {
        const loggerUrl = new URL(
          './Logger.ts',
          import.meta.url,
        ).href;
        const child = spawn(
          process.execPath,
          [
            '--input-type=module',
            '-e',
            `
              import { createLogger } from ${JSON.stringify(loggerUrl)};
              const logger = createLogger({ pretty: true });
              const timer = setInterval(() => logger.info('tick'), 10);
              process.on('SIGTERM', () => { clearInterval(timer); logger.info('stopping'); });
            `,
          ],
          {
            stdio: [
              'ignore',
              'pipe',
              'ignore',
            ],
          },
        );
        await once(
          child.stdout,
          'data',
        );
        child.stdout.destroy();
        await delay(200);
        const exited = once(
          child,
          'exit',
        );
        child.kill('SIGTERM');
        const outcome = await Promise.race([
          exited.then(() => 'exited'),
          delay(5000).then(() => 'still running'),
        ]);
        child.kill('SIGKILL');
        expect(outcome).toBe('exited');
      },
      10_000,
    );
  },
);
