import { readFileSync } from 'node:fs';
import { createError } from '@/lib/errors';
import type { MqttConfig } from './types';

const SECURE_SCHEME = /^(mqtts|wss|tls|ssl):/i;

const TLS_FILE_KEYS = [
  'ca',
  'cert',
  'key',
] as const;

export type TlsFiles = Partial<Record<typeof TLS_FILE_KEYS[number], Buffer>>;

/** The configured TLS files, read. `undefined` when the broker URL has no TLS scheme: then none is read. */
export function readTlsFiles({
  broker,
  tls,
}: Pick<MqttConfig, 'broker' | 'tls'>): TlsFiles | undefined {
  if (!SECURE_SCHEME.test(broker)) {
    return undefined;
  }
  const files: TlsFiles = {};
  for (const key of TLS_FILE_KEYS) {
    const path = tls[key];
    if (path !== undefined) {
      files[key] = readPem(
        path,
        key,
      );
    }
  }
  return files;
}

function readPem(
  path: string,
  label: keyof TlsFiles,
): Buffer {
  try {
    return readFileSync(path);
  } catch (error) {
    throw createError({
      name: 'MqttTlsFileError',
      message: `Failed to read TLS ${label} file at '${path}'`,
      cause: error,
      metadata: { path },
    });
  }
}
