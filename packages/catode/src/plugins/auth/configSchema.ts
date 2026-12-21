import { z } from 'zod';

export const authConfigSchema = z.object({
  enabled: z.boolean().default(false)
    .meta({
      title: 'Enable authentication',
      description:
        'Require an approved client token (or a loopback connection) for the REST API. Off by default — exposure is otherwise the proxy/host-binding\'s job.',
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
        'Per-role CIDR allowlists: a direct connection (no X-Forwarded-* header) whose '
        + 'peer address falls in a role\'s ranges is granted that role without a token — '
        + 'the bootstrap path. Default: loopback → admin (so the first client is approved '
        + 'on the box). Extend admin (or add operator/viewer ranges) for trusted subnets, '
        + 'e.g. a Docker network. Empty admin = require a token even locally. A request '
        + 'carrying forwarding headers never qualifies (the peer is a proxy, not the client). '
        + 'Most-privileged matching network wins.',
    }),
});
