import type { AddressDefinition } from '@catode/catode';

export type DocsSettings = {
  host?: string | undefined;
  port: number;
};

export type RestApiSettings = {
  enabled?: boolean | undefined;
  host: string;
};

const LOOPBACK = '127.0.0.1';

// After the web UI, whose entry has the default order 0.
const DOCS_ORDER = 1;

/** `restApi` is where the REST API listens, and `undefined` while it is disabled. */
export const bindHost = (
  settings: DocsSettings,
  restApi: Pick<RestApiSettings, 'host'> | undefined,
): string => settings.host ?? restApi?.host ?? LOOPBACK;

export const docsAddress = (
  settings: DocsSettings,
  restApi: Pick<RestApiSettings, 'host'> | undefined,
): AddressDefinition => ({
  name: 'site',
  title: 'Documentation',
  protocol: 'http',
  host: bindHost(
    settings,
    restApi,
  ),
  port: settings.port,
  ui: true,
  order: DOCS_ORDER,
});
