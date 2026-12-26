import {
  pino,
  stdSerializers,
} from 'pino';
import type {
  Logger,
  LoggerOptions,
} from 'pino';
import pinoPretty from 'pino-pretty';

export type {
  Logger,
  LoggerOptions,
};

export type CreateLoggerOptions = LoggerOptions & {
  /** Enable human-readable output via pino-pretty. Off by default. */
  pretty?: boolean;
};

export function createLogger(options: CreateLoggerOptions = {}): Logger {
  const {
    pretty,
    ...pinoOptions
  } = options;
  const withDefaults = {
    level: 'info',
    ...pinoOptions,
    // pino only serializes an error under `err`; under `error` its message and stack would be dropped.
    serializers: {
      error: stdSerializers.errWithCause,
      ...pinoOptions.serializers,
    },
  };
  // In-process, not a transport: a transport's worker thread never ends once stdout is gone, and the process outlives SIGTERM.
  return pretty
    ? pino(
        withDefaults,
        pinoPretty({ sync: true }),
      )
    : pino(withDefaults);
}
