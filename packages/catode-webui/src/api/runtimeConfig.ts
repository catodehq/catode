// `catode webui` serves this file; any other host (vite, a plain file server) does not.
const RUNTIME_CONFIG_URL = '/config.json';

let gatewayUrl: string | null = null;

/** The gateway URL the server that delivered this UI told us about, if it did. */
export const servedGatewayUrl = (): string | null => gatewayUrl;

export async function loadRuntimeConfig(): Promise<void> {
  try {
    const response = await fetch(RUNTIME_CONFIG_URL);
    const { apiPort } = await response.json() as { apiPort?: unknown };
    if (response.ok && typeof apiPort === 'number') {
      gatewayUrl = `${window.location.protocol}//${window.location.hostname}:${apiPort.toString()}`;
    }
  } catch {
    gatewayUrl = null;
  }
}
