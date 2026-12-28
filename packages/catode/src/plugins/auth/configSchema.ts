import { z } from 'zod';

export const authConfigSchema = z.object({
  enabled: z.boolean().default(false)
    .meta({
      title: 'Enable authentication',
      description:
        'Require an access token for the REST API and for renderer connections. Connections from `trustedNetworks` don\'t need a token. If disabled, everyone who can reach the gateway has full access.',
    }),
  trustedNetworks: z
    .object({
      admin: z.array(z.string()).default([
        '127.0.0.1/32',
        '::1/128',
      ]),
      operator: z.array(z.string()).default([]),
      viewer: z.array(z.string()).default([]),
    })
    .prefault({})
    .meta({
      title: 'Trusted source networks',
      description:
        'IP ranges in CIDR notation that get a role without a token, for example a Docker network. By default, connections from the same computer have the role `admin`. Set `admin` to an empty list to require a token for them too. If an address matches several roles, it gets the one with the most permissions. Requests that were forwarded by a proxy only match if the proxy is listed in `trustProxy`.',
    }),
});
