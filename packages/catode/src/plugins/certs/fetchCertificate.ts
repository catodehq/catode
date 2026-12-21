import { Buffer } from 'node:buffer';
import { connect } from 'node:tls';
import type { PeerCertificate } from 'node:tls';
import { createError } from '@/lib/errors';

export type FetchedCertificate = {
  fingerprint: string;
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
};

/** Connect to `url` with `rejectUnauthorized: false` and return the peer cert fingerprint + metadata. */
export async function fetchCertificate(
  url: string,
  timeoutMs: number,
): Promise<FetchedCertificate> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch (error) {
    throw createError({
      name: 'CertFetchInvalidUrlError',
      message: `Invalid URL: ${url}`,
      cause: error,
      metadata: { url },
    });
  }
  if (parsed.protocol !== 'https:') {
    throw createError({
      name: 'CertFetchInvalidUrlError',
      message: `URL must use https://; got ${parsed.protocol}`,
      metadata: { url },
    });
  }

  return await new Promise<FetchedCertificate>((
    resolve,
    reject,
  ) => {
    const socket = connect({
      host: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : 443,
      servername: parsed.hostname,
      rejectUnauthorized: false,
      timeout: timeoutMs,
    });

    let settled = false;
    const settle = (fn: () => void): void => {
      if (settled) {
        return;
      }
      settled = true;
      try {
        socket.destroy();
      } catch {
        // ignore — we're tearing down anyway
      }
      fn();
    };

    socket.once(
      'secureConnect',
      () => {
        const cert = socket.getPeerCertificate(true);
        if (isEmptyCert(cert)) {
          settle(() => reject(createError({
            name: 'CertFetchEmptyError',
            message: `${parsed.hostname} did not present a certificate`,
            metadata: { url },
          })));
          return;
        }
        try {
          const fetched: FetchedCertificate = {
            fingerprint: hexToElectronFingerprint(cert.fingerprint256),
            subject: stringifyDn(cert.subject),
            issuer: stringifyDn(cert.issuer),
            validFrom: new Date(cert.valid_from).toISOString(),
            validTo: new Date(cert.valid_to).toISOString(),
          };
          settle(() => resolve(fetched));
        } catch (error) {
          settle(() => reject(createError({
            name: 'CertFetchParseError',
            message: `Failed to parse certificate from ${parsed.hostname}: ${error instanceof Error ? error.message : String(error)}`,
            cause: error,
            metadata: { url },
          })));
        }
      },
    );

    socket.once(
      'timeout',
      () => {
        settle(() => reject(createError({
          name: 'CertFetchTimeoutError',
          message: `TLS connect to ${parsed.hostname} timed out after ${String(timeoutMs)}ms`,
          metadata: {
            url,
            timeoutMs,
          },
        })));
      },
    );

    socket.once(
      'error',
      (error: Error) => {
        settle(() => reject(createError({
          name: 'CertFetchError',
          message: `Failed to connect to ${parsed.hostname}: ${error.message}`,
          cause: error,
          metadata: { url },
        })));
      },
    );
  });
}

/** Convert Node's colon-hex sha256 fingerprint to Electron's `sha256/<base64>` form. */
export function hexToElectronFingerprint(hex: string): string {
  const bytes = Buffer.from(
    hex.replace(
      /:/g,
      '',
    ),
    'hex',
  );
  return `sha256/${bytes.toString('base64')}`;
}

function stringifyDn(dn: PeerCertificate['subject']): string {
  if (typeof dn !== 'object' || dn === null) {
    return '';
  }
  return Object.entries(dn as Record<string, unknown>)
    .map(([
      key,
      value,
    ]) => `${key}=${String(value)}`)
    .join(', ');
}

function isEmptyCert(cert: PeerCertificate | object | null): cert is Record<string, never> {
  return cert === null || cert === undefined || Object.keys(cert).length === 0;
}
