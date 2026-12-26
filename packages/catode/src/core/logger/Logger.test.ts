import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import {
  describe,
  expect,
  it,
} from 'vitest';
import { createError } from '@/lib/errors';
import { createLogger } from './Logger';
import type { CreateLoggerOptions } from './Logger';

type LogRecord = Record<string, unknown> & {
  error?: unknown;
  err?: unknown;
};

function createCapturingLogger(options: CreateLoggerOptions = {}) {
  const records: LogRecord[] = [];
  const logger = createLogger({
    ...options,
    hooks: {
      streamWrite: (line) => {
        records.push(JSON.parse(line) as LogRecord);
        return '';
      },
    },
  });
  return {
    logger,
    records,
  };
}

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
      'writes an Error under the key error with its type, message and stack',
      () => {
        const {
          logger,
          records,
        } = createCapturingLogger();
        logger.error(
          { error: new TypeError('value is not a number') },
          'failed',
        );
        expect(records[0]?.error).toEqual({
          type: 'TypeError',
          message: 'value is not a number',
          stack: expect.stringMatching(/^TypeError: value is not a number\n\s+at /),
        });
      },
    );

    it(
      'writes an error from createError with its name as type, its component, its metadata and its cause',
      () => {
        const {
          logger,
          records,
        } = createCapturingLogger();
        const cause = new SyntaxError('Unexpected token } in JSON');
        logger.error(
          {
            error: createError({
              name: 'SnapshotInvalidError',
              component: 'store',
              message: 'Snapshot is not valid JSON',
              cause,
              metadata: { slice: 'layouts' },
            }),
          },
          'snapshot rejected',
        );
        expect(records[0]?.error).toEqual({
          type: 'SnapshotInvalidError',
          message: '[store] Snapshot is not valid JSON',
          stack: expect.stringMatching(/^SnapshotInvalidError: \[store\] Snapshot is not valid JSON\n\s+at /),
          component: 'store',
          metadata: { slice: 'layouts' },
          cause: {
            type: 'SyntaxError',
            message: 'Unexpected token } in JSON',
            stack: expect.stringMatching(/^SyntaxError: Unexpected token } in JSON\n\s+at /),
          },
        });
      },
    );

    it(
      'writes the name of every error from createError in a cause chain',
      () => {
        const {
          logger,
          records,
        } = createCapturingLogger();
        logger.error(
          {
            error: createError({
              name: 'PluginStartFailedError',
              message: 'outer',
              cause: createError({
                name: 'MqttTlsFileError',
                message: 'inner',
                cause: 'a cause that is a string',
              }),
            }),
          },
          'failed',
        );
        expect(records[0]?.error).toMatchObject({
          type: 'PluginStartFailedError',
          message: 'outer',
          cause: {
            type: 'MqttTlsFileError',
            message: 'inner',
            cause: 'a cause that is a string',
          },
        });
      },
    );

    it(
      'writes a value under the key error that is not an Error unchanged',
      () => {
        const {
          logger,
          records,
        } = createCapturingLogger();
        logger.warn(
          { error: 'connection refused' },
          'string',
        );
        logger.warn(
          {
            error: {
              message: 'an object with a message',
              attempts: 3,
            },
          },
          'object',
        );
        logger.warn(
          { error: null },
          'null',
        );
        expect(records.map((record) => record.error)).toEqual([
          'connection refused',
          {
            message: 'an object with a message',
            attempts: 3,
          },
          null,
        ]);
      },
    );

    it(
      'child() writes an Error under the key error like its parent',
      () => {
        const {
          logger,
          records,
        } = createCapturingLogger();
        logger.child({ plugin: 'lock' }).error(
          {
            error: createError({
              name: 'LockFailedError',
              component: 'plugin:lock',
              message: 'no',
            }),
          },
          'failed',
        );
        expect(records[0]).toMatchObject({
          plugin: 'lock',
          error: {
            type: 'LockFailedError',
            message: '[plugin:lock] no',
            stack: expect.stringMatching(/^LockFailedError: /),
            component: 'plugin:lock',
          },
        });
      },
    );

    it(
      'keeps a serializer the caller passes for another key',
      () => {
        const {
          logger,
          records,
        } = createCapturingLogger({
          serializers: {
            renderer: (name: string) => name.toUpperCase(),
          },
        });
        logger.error(
          {
            renderer: 'kitchen',
            error: new Error('capture failed'),
          },
          'failed',
        );
        expect(records[0]).toMatchObject({
          renderer: 'KITCHEN',
          error: {
            type: 'Error',
            message: 'capture failed',
          },
        });
      },
    );

    it(
      'uses a serializer the caller passes for the key error instead of its own',
      () => {
        const {
          logger,
          records,
        } = createCapturingLogger({
          serializers: {
            error: (error: Error) => error.message,
          },
        });
        logger.error(
          { error: new Error('capture failed') },
          'failed',
        );
        expect(records[0]?.error).toBe('capture failed');
      },
    );

    it(
      'leaves the key err to the serializer pino ships for it',
      () => {
        const {
          logger,
          records,
        } = createCapturingLogger();
        logger.error(
          {
            err: new RangeError(
              'outer',
              { cause: new Error('inner') },
            ),
          },
          'failed',
        );
        expect(records[0]?.err).toEqual({
          type: 'RangeError',
          message: 'outer: inner',
          stack: expect.stringMatching(/^RangeError: outer\n[\s\S]+\ncaused by: Error: inner\n/),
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
