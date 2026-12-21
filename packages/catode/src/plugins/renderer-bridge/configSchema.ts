import { z } from 'zod';

export const rendererBridgeConfigSchema = z.object({
  enabled: z.boolean().optional().meta({
    title: 'Enabled',
    description: 'Set to false to disable the renderer-bridge server',
  }),
  host: z.string().default('127.0.0.1').meta({
    title: 'Listen address',
    description: 'TCP host the WebSocket server binds to',
  }),
  port: z.number().int().min(1).max(65535).default(5100)
    .meta({
      title: 'Port',
      description: 'TCP port the WebSocket server listens on',
    }),
  trustProxy: z.array(z.string()).default([]).meta({
    title: 'Trusted proxy networks',
    description:
      'CIDRs of any reverse proxy in front of the bridge. When set, '
      + '`X-Forwarded-For` from those peers is honored to resolve a renderer\'s '
      + 'real client IP for auth.trustedNetworks; a direct spoofed XFF is ignored. '
      + 'Empty (default) = no proxy. List the proxy hops only, not client ranges.',
  }),
});
