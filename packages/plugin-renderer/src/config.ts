import { parseArgs } from 'node:util';

export type RendererConfig = {
  bridgeUrl: string;
  rendererName: string;
  /** Sent as `?token=` — browser WebSocket can't set Authorization headers. */
  token?: string;
  reconnectMs: number;
  fullscreen: boolean;
  kiosk: boolean;
  width: number;
  height: number;
  devtools: boolean;
  /** Off: no splash at the start; `renderer-bridge:identify-renderers` still shows it. */
  splash: boolean;
};

const DEFAULTS = {
  bridgeUrl: 'ws://127.0.0.1:5100/',
  rendererName: 'main',
  reconnectMs: 1000,
  fullscreen: true,
  kiosk: false,
  width: 1920,
  height: 1080,
  devtools: false,
  splash: true,
};

export function loadConfig(argv: readonly string[]): RendererConfig {
  const userArgs = argv.slice(2);

  const { values } = parseArgs({
    args: userArgs as string[],
    options: {
      'bridge-url': { type: 'string' },
      'renderer-name': { type: 'string' },
      token: { type: 'string' },
      'reconnect-ms': { type: 'string' },
      fullscreen: { type: 'boolean' },
      'no-fullscreen': { type: 'boolean' },
      kiosk: { type: 'boolean' },
      width: { type: 'string' },
      height: { type: 'string' },
      devtools: { type: 'boolean' },
      splash: { type: 'boolean' },
      'no-splash': { type: 'boolean' },
    },
    allowPositionals: true,
    strict: false,
  });

  const fullscreen
    = values['no-fullscreen'] === true
      ? false
      : ((values.fullscreen as boolean | undefined) ?? DEFAULTS.fullscreen);

  const token = values.token as string | undefined;

  return {
    bridgeUrl: (values['bridge-url'] as string | undefined) ?? DEFAULTS.bridgeUrl,
    rendererName: (values['renderer-name'] as string | undefined) ?? DEFAULTS.rendererName,
    // exactOptionalPropertyTypes rejects explicit `undefined` for optional fields
    ...(token !== undefined ? { token } : {}),
    reconnectMs: parseNumber(
      values['reconnect-ms'],
      DEFAULTS.reconnectMs,
    ),
    fullscreen,
    kiosk: (values.kiosk as boolean | undefined) ?? DEFAULTS.kiosk,
    width: parseNumber(
      values.width,
      DEFAULTS.width,
    ),
    height: parseNumber(
      values.height,
      DEFAULTS.height,
    ),
    devtools: (values.devtools as boolean | undefined) ?? DEFAULTS.devtools,
    splash: values['no-splash'] === true
      ? false
      : ((values.splash as boolean | undefined) ?? DEFAULTS.splash),
  };
}

function parseNumber(
  value: unknown,
  fallback: number,
): number {
  if (typeof value !== 'string') {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
