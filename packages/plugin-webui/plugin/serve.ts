import type { AddressDefinition } from '@catode/catode';

export type WebuiSettings = {
  host?: string | undefined;
  port: number;
};

export type RestApiAddress = {
  host: string;
  port: number;
};

export type RuntimeConfig = {
  apiPort: number;
  apiLocalOnly: boolean;
};

export const isLoopback = (host: string): boolean => host === 'localhost' || host === '::1' || host.startsWith('127.');

export const bindHost = (
  settings: WebuiSettings,
  restApi: Pick<RestApiAddress, 'host'>,
): string => settings.host ?? restApi.host;

export const webuiAddress = (
  settings: WebuiSettings,
  restApi: Pick<RestApiAddress, 'host'>,
): AddressDefinition => ({
  name: 'ui',
  title: 'Web UI',
  protocol: 'http',
  host: bindHost(
    settings,
    restApi,
  ),
  port: settings.port,
  ui: true,
});

export const urlHost = (host: string): string => (host.includes(':') ? `[${host}]` : host);

export const runtimeConfig = (restApi: RestApiAddress): RuntimeConfig => ({
  apiPort: restApi.port,
  apiLocalOnly: isLoopback(restApi.host),
});

export const unreachableApiWarning = (
  host: string,
  restApi: RestApiAddress,
): string | null => (!isLoopback(host) && isLoopback(restApi.host)
  ? `warning: the web UI listens on ${host} but rest-api.host is ${restApi.host}; `
  + 'browsers on other machines will load the UI and then fail to reach the API. '
  + 'Set rest-api.host and leave webui.host unset to have it follow.'
  : null);
