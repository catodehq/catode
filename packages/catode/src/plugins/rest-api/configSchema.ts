import { z } from 'zod';

export const restApiConfigSchema = z.object({
  enabled: z.boolean().optional().meta({
    title: 'Enabled',
    description: 'Set to false to disable the REST API server',
  }),
  host: z.string().default('127.0.0.1').meta({
    title: 'Listen address',
    description: 'TCP host the REST API server binds to. Defaults to 127.0.0.1; bind to 0.0.0.0 to allow remote control.',
  }),
  port: z.number().int().min(1).max(65535).default(5040)
    .meta({
      title: 'Port',
      description: 'TCP port the REST API server listens on',
    }),
  cors: z.boolean().default(true).meta({
    title: 'CORS',
    description: 'Allow cross-origin requests from any origin. Default true for browser-based admin UIs.',
  }),
  trustProxy: z.array(z.string()).default([]).meta({
    title: 'Trusted proxy networks',
    description:
      'CIDRs of the reverse proxy/proxies in front of the gateway. When set, '
      + '`X-Forwarded-For` from those peers is honored to resolve the real client '
      + 'IP (used by auth.trustedNetworks); a direct client\'s spoofed XFF is '
      + 'ignored. Empty (default) = no proxy: any forwarded request is refused '
      + 'network trust. List the proxy hops only, NOT client ranges.',
  }),
});
