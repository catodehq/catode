export type RendererSettings = {
  'bridge-url'?: string | undefined;
  name: string;
  token?: string | undefined;
  'reconnect-ms': number;
  fullscreen: boolean;
  kiosk: boolean;
  width: number;
  height: number;
  devtools: boolean;
  splash: boolean;
};

export type BridgeAddress = {
  host: string;
  port: number;
};

const WILDCARD_HOSTS = new Set([
  '0.0.0.0',
  '::',
]);

/** Where a renderer on this machine reaches the renderer-bridge of the gateway configured here. */
export function localBridgeUrl(bridge: BridgeAddress): string {
  const host = WILDCARD_HOSTS.has(bridge.host) ? '127.0.0.1' : bridge.host;
  return `ws://${host.includes(':') ? `[${host}]` : host}:${String(bridge.port)}/`;
}

/** The flags `dist/main.cjs` parses (src/config.ts), from the `renderer` config slice. */
export function electronArgs(
  settings: RendererSettings,
  bridgeUrl: string,
): string[] {
  return [
    '--bridge-url',
    bridgeUrl,
    '--renderer-name',
    settings.name,
    ...(settings.token === undefined
      ? []
      : [
          '--token',
          settings.token,
        ]),
    '--reconnect-ms',
    String(settings['reconnect-ms']),
    settings.fullscreen ? '--fullscreen' : '--no-fullscreen',
    ...(settings.kiosk ? ['--kiosk'] : []),
    '--width',
    String(settings.width),
    '--height',
    String(settings.height),
    ...(settings.devtools ? ['--devtools'] : []),
    settings.splash ? '--splash' : '--no-splash',
  ];
}
