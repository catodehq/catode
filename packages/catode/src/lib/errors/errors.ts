type ErrorMetadata = {
  [key: string]: unknown;
};

type KnownErrorComponent
  = | 'command'
    | 'config'
    | 'method'
    | 'plugin'
    | 'query'
    | 'repl'
    | 'resource'
    | 'schema'
    | 'settings'
    | 'store';

/** `(string & {})` keeps the union from collapsing to `string` and losing autocomplete. */
export type ErrorComponent = KnownErrorComponent | (string & {});

/**
 * What went wrong, for an error that is the caller's doing: no such thing, a clash with what exists,
 * input that is not valid, not allowed, not signed in. A transport answers by it. An error without a
 * kind is a fault of the gateway.
 */
export type ErrorKind = 'not-found' | 'conflict' | 'invalid' | 'forbidden' | 'unauthorized';

export type ErrorLike = Error & {
  name?: string;
  message?: string;
  stack?: string;
  cause?: unknown;
  kind?: ErrorKind;
  component?: ErrorComponent;
  metadata?: ErrorMetadata;
};

export type AppError = Error & {
  name: string;
  kind?: ErrorKind;
  component?: ErrorComponent;
  cause?: unknown;
  metadata?: ErrorMetadata;
  [APP_ERROR]: true;
};

export type ErrorName = `${string}Error`;

type CreateErrorOptions = {
  name: ErrorName;
  kind?: ErrorKind;
  message: string;
  component?: ErrorComponent;
  cause?: unknown;
  metadata?: ErrorMetadata;
};

const APP_ERROR = Symbol('APP_ERROR');

export function createError({
  name,
  kind,
  message,
  component,
  cause,
  metadata,
}: CreateErrorOptions): AppError {
  const error: ErrorLike = new Error(component ? `[${component}] ${message}` : message) as AppError;

  Object.defineProperty(
    error,
    'name',
    {
      value: name,
      enumerable: false,
      writable: true,
    },
  );

  if (kind !== undefined) {
    error.kind = kind;
  }

  if (component !== undefined) {
    error.component = component;
  }

  if (cause !== undefined) {
    error.cause = cause;
  }

  if (metadata !== undefined) {
    error.metadata = {
      ...metadata,
    };
  }

  (error as AppError)[APP_ERROR] = true;

  if ('captureStackTrace' in Error) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (Error as any).captureStackTrace(
      error,
      createError,
    );
  }

  return error as AppError;
}

// The message without its `[component]` log prefix: what a person is shown.
export function plainMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return isAppError(error) && error.component !== undefined && message.startsWith(`[${error.component}] `)
    ? message.slice(error.component.length + 3)
    : message;
}

export function isAppError(error: unknown): error is AppError {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return error instanceof Error && (error as any)[APP_ERROR] === true;
}

export function ensureAppError(
  error: unknown,
  fallback: {
    name: ErrorName;
    component?: ErrorComponent;
    message?: string;
    metadata?: ErrorMetadata;
  },
): AppError {
  if (isAppError(error)) {
    return error;
  }
  const message = fallback.message
    ?? (error instanceof Error ? error.message : String(error));
  return createError({
    name: fallback.name,
    message,
    cause: error,
    // Conditional spreads: exactOptionalPropertyTypes rejects an explicit
    // `undefined` for `component` / `metadata` (their types don't include it).
    ...(fallback.component !== undefined ? { component: fallback.component } : {}),
    ...(fallback.metadata !== undefined ? { metadata: fallback.metadata } : {}),
  });
}
