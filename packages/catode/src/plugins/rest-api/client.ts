import { loadConfigRaw } from '@/core/config';
import { restApiConfigSchema } from './configSchema';
import { API_PREFIX } from './httpHelpers';

export async function resolveRestBaseUrl(argv: string[]): Promise<string> {
  const raw = await loadConfigRaw({ argv });
  const restApi = restApiConfigSchema.parse(raw['rest-api'] ?? {});
  return `http://${restApi.host}:${String(restApi.port)}${API_PREFIX}`;
}

export function authHeaders(token: string | undefined): Record<string, string> {
  return token === undefined || token === '' ? {} : { authorization: `Bearer ${token}` };
}

export type RestResult
  = | { ok: true;
    data: unknown; }
    | { ok: false;
      error: string; };

export async function restRequest(
  url: string,
  init?: RequestInit,
): Promise<RestResult> {
  let response: Response;
  try {
    response = await fetch(
      url,
      init,
    );
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  const text = await response.text();

  if (!response.ok) {
    return {
      ok: false,
      error: extractError(
        text,
        response.status,
      ),
    };
  }

  if (text === '') {
    return {
      ok: true,
      data: undefined,
    };
  }
  try {
    return {
      ok: true,
      data: JSON.parse(text),
    };
  } catch {
    return {
      ok: true,
      data: text,
    };
  }
}

function extractError(
  text: string,
  status: number,
): string {
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } | string };
    const message = typeof parsed.error === 'string'
      ? parsed.error
      : parsed.error?.message;
    return message ?? `HTTP ${String(status)}`;
  } catch {
    return text === '' ? `HTTP ${String(status)}` : `HTTP ${String(status)}: ${text}`;
  }
}
