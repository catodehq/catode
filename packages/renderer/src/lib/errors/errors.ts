type ErrorMetadata = {
  [key: string]: unknown;
};

type ErrorComponent = 'Channel';

export type ErrorLike = Error & {
  name?: string;
  message?: string;
  stack?: string;
  cause?: unknown;
  component?: ErrorComponent;
  metadata?: ErrorMetadata;
};

export type AppError = Error & {
  name: string;
  component?: ErrorComponent;
  cause?: unknown;
  metadata?: ErrorMetadata;
  [APP_ERROR]: true;
};

type CreateErrorOptions = {
  name: string;
  message: string;
  component?: string;
  cause?: unknown;
  metadata?: ErrorMetadata;
};

const APP_ERROR = Symbol('APP_ERROR');

export function createError({
  name,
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

export function isAppError(error: unknown): error is AppError {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return error instanceof Error && (error as any)[APP_ERROR] === true;
}
