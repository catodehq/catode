import {
  pino,
  stdSerializers,
} from 'pino';
import type {
  Logger,
  LoggerOptions,
  SerializedError,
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

function isSerializedError(value: unknown): value is SerializedError {
  return typeof value === 'object' && value !== null && (value as { raw?: unknown }).raw instanceof Error;
}

// pino writes the constructor's name as `type`; for an error from createError that is `Error`, its name says which one.
function writeNameAsType(value: unknown): void {
  if (!isSerializedError(value)) {
    return;
  }
  if (value.raw.name !== 'Error') {
    value.type = value.raw.name;
  }
  writeNameAsType(value.cause);
  value.aggregateErrors?.forEach(writeNameAsType);
}

function serializeError(value: unknown): unknown {
  if (!(value instanceof Error)) {
    return value;
  }
  const serialized = stdSerializers.errWithCause(value);
  writeNameAsType(serialized);
  return serialized;
}

export function createLogger(options: CreateLoggerOptions = {}): Logger {
  const {
    pretty,
    ...pinoOptions
  } = options;
  const withDefaults = {
    level: 'info',
    ...pinoOptions,
    serializers: {
      error: serializeError,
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
