import { z } from 'zod';

export const rendererBridgeConfigSchema = z.object({
  enabled: z.boolean().optional().meta({
    title: 'Enabled',
    description: 'Enable the WebSocket server for renderers',
  }),
  host: z.string().default('127.0.0.1').meta({
    title: 'Listen address',
    description: 'IP address that the WebSocket server listens on. Use `0.0.0.0` to allow connections from other computers.',
  }),
  port: z.number().int().min(1).max(65535).default(5100)
    .meta({
      title: 'Port',
      description: 'Port of the WebSocket server',
    }),
  trustProxy: z.array(z.string()).default([]).meta({
    title: 'Trusted proxy networks',
    description:
      'IP ranges of your reverse proxies in CIDR notation. The gateway reads the address of the renderer from the `X-Forwarded-For` header of these proxies and uses it for `auth.trustedNetworks`. The header is ignored for all other connections. Don\'t add the addresses of renderers.',
  }),
});
