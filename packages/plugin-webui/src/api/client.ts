import { servedGatewayUrl } from '@/api/runtimeConfig';
import type {
  ApiErrorEnvelope,
  ApiIssue,
} from '@/api/types';
import {
  apiUrl,
  signalUnauthorized,
  token,
} from '@/stores/session';

const DEFAULT_BASE_URL = 'http://127.0.0.1:5040';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly serverName: string;
  readonly issues: ApiIssue[];

  constructor(params: {
    message: string;
    code: string;
    status: number;
    serverName: string;
    issues: ApiIssue[];
  }) {
    super(params.message);
    this.name = 'ApiError';
    this.code = params.code;
    this.status = params.status;
    this.serverName = params.serverName;
    this.issues = params.issues;
  }
}

export function gatewayUrl(): string {
  const configured = apiUrl() ?? servedGatewayUrl() ?? import.meta.env.VITE_CATODE_API_URL ?? DEFAULT_BASE_URL;
  return configured.replace(
    /\/+$/,
    '',
  );
}

export function apiBaseUrl(): string {
  return `${gatewayUrl()}/api/v1`;
}

export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export async function request<T>(
  method: Method,
  path: string,
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = {};
  const current = token();
  if (current !== null) {
    headers.Authorization = `Bearer ${current}`;
  }

  const init: RequestInit = {
    method,
    headers,
    credentials: 'omit',
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }

  const response = await fetch(
    `${apiBaseUrl()}${path}`,
    init,
  );

  if (response.status === 401) {
    signalUnauthorized();
  }
  if (!response.ok) {
    throw await toApiError(response);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return await response.json() as T;
}

// Binary reads (screenshots) still need the bearer header, so they can't be
// plain <img src> URLs; callers turn the blob into an object URL.
export async function requestBlob(path: string): Promise<Blob> {
  const headers: Record<string, string> = {};
  const current = token();
  if (current !== null) {
    headers.Authorization = `Bearer ${current}`;
  }
  const response = await fetch(
    `${apiBaseUrl()}${path}`,
    {
      headers,
      credentials: 'omit',
    },
  );
  if (response.status === 401) {
    signalUnauthorized();
  }
  if (!response.ok) {
    throw await toApiError(response);
  }
  return await response.blob();
}

async function toApiError(response: Response): Promise<ApiError> {
  let parsed: ApiErrorEnvelope | null = null;
  try {
    parsed = await response.json() as ApiErrorEnvelope;
  } catch {
    parsed = null;
  }
  const envelope = parsed?.error;
  return new ApiError({
    message: envelope?.message ?? response.statusText ?? 'Request failed',
    code: envelope?.code ?? 'unknown_error',
    status: envelope?.statusCode ?? response.status,
    serverName: envelope?.name ?? 'Error',
    issues: envelope?.issues ?? [],
  });
}
