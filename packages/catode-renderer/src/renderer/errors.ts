import type { ChromiumNetError } from 'chromium-net-errors';
import { createError } from '@/lib/errors';
import type { AppError } from '@/lib/errors';

/** Discriminate by `name` — `instanceof` doesn't work; `createError` returns plain branded `Error`s. */
export type ChannelError = AppError & {
  code: number | null;
  description: string;
};

export type ChannelErrorName
  = | 'ChannelTimeoutError'
    | 'ChannelCrashedError'
    | 'ChannelConnectionError'
    | 'ChannelDnsError'
    | 'ChannelCertificateError'
    | 'ChannelHttpError'
    | 'ChannelCacheError'
    | 'ChannelSystemError'
    | 'UnexpectedChannelError';

export type CreateChannelErrorOptions = {
  name: ChannelErrorName;
  message: string;
  cause?: unknown;
  code?: number | null;
  description?: string;
};

export function createChannelError({
  name,
  message,
  cause,
  code,
  description,
}: CreateChannelErrorOptions): ChannelError {
  const error = createError({
    name,
    component: 'Channel',
    message,
    cause,
  }) as ChannelError;
  error.code = code ?? null;
  error.description = description ?? name;
  return error;
}

export function wrapChromiumError(error: ChromiumNetError): ChannelError {
  return createChannelError({
    name: channelErrorNameForKind(error.kind),
    message: error.message,
    cause: error,
    code: error.code,
    description: error.description,
  });
}

function channelErrorNameForKind(kind: ChromiumNetError['kind']): ChannelErrorName {
  switch (kind) {
    case 'connection':
      return 'ChannelConnectionError';
    case 'dns':
      return 'ChannelDnsError';
    case 'certificate':
    case 'certificate-manager':
      return 'ChannelCertificateError';
    case 'http':
      return 'ChannelHttpError';
    case 'cache':
      return 'ChannelCacheError';
    case 'system':
    case 'ftp':
      return 'ChannelSystemError';
    case 'unknown':
      return 'UnexpectedChannelError';
  }
}
