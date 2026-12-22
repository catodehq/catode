import { createSignal } from 'solid-js';
import { apiUrl } from '@/stores/session';

// `catode webui` serves this file; any other host (vite, a plain file server) does not.
const RUNTIME_CONFIG_URL = '/config.json';

type ServedConfig = {
  apiPort?: unknown;
  apiLocalOnly?: unknown;
};

let gatewayUrl: string | null = null;

const [
  servedGatewayRefused,
  setServedGatewayRefused,
] = createSignal(false);

/** The gateway URL the server that delivered this UI told us about, if it did. */
export const servedGatewayUrl = (): string | null => gatewayUrl;

/** The gateway only listens on its own machine and this page was loaded from another one. */
export const gatewayOutOfReach = (): boolean => servedGatewayRefused() && apiUrl() === null;

const isLoopback = (host: string): boolean => host === 'localhost' || host === '[::1]' || host.startsWith('127.');

// Any HTTP answer, a 401 included, means the gateway is there; only a failed connection does not.
async function connects(url: string): Promise<boolean> {
  try {
    await fetch(
      `${url}/api/v1`,
      { credentials: 'omit' },
    );
    return true;
  } catch {
    return false;
  }
}

export async function loadRuntimeConfig(): Promise<void> {
  try {
    const response = await fetch(RUNTIME_CONFIG_URL);
    const {
      apiPort,
      apiLocalOnly,
    } = await response.json() as ServedConfig;
    if (!response.ok || typeof apiPort !== 'number') {
      return;
    }
    gatewayUrl = `${window.location.protocol}//${window.location.hostname}:${apiPort.toString()}`;
    if (apiLocalOnly === true && !isLoopback(window.location.hostname)) {
      setServedGatewayRefused(!await connects(gatewayUrl));
    }
  } catch {
    gatewayUrl = null;
  }
}
