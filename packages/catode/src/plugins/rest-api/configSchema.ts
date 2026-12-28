import { z } from 'zod';

export const restApiConfigSchema = z.object({
  enabled: z.boolean().optional().meta({
    title: 'Enabled',
    description: 'Enable the REST API',
  }),
  host: z.string().default('127.0.0.1').meta({
    title: 'Listen address',
    description: 'IP address that the REST API listens on. Use `0.0.0.0` to allow connections from other computers.',
  }),
  port: z.number().int().min(1).max(65535).default(5040)
    .meta({
      title: 'Port',
      description: 'Port of the REST API',
    }),
  cors: z.boolean().default(true).meta({
    title: 'CORS',
    description: 'Allow cross-origin requests from all origins. The web UI requires this.',
  }),
  trustProxy: z.array(z.string()).default([]).meta({
    title: 'Trusted proxy networks',
    description:
      'IP ranges of your reverse proxies in CIDR notation. The gateway reads the address of the client from the `X-Forwarded-For` header of these proxies and uses it for `auth.trustedNetworks`. The header is ignored for all other connections. Don\'t add the addresses of clients.',
  }),
});
