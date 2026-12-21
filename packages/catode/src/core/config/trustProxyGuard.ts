// Default import: ipaddr.js is a CJS `export =` module; a namespace import
// doesn't expose its members through the ESM bundle (see trustedNetworks.ts).
import ipaddr from 'ipaddr.js';
import { createError } from '@/lib/errors';
import type { Config } from './Config';

type ParsedCidr = ReturnType<typeof ipaddr.parseCIDR>;

// A trustProxy range overlapping a trustedNetworks range lets a host in the
// overlap spoof X-Forwarded-For to forge a trusted client IP and escalate roles.
export function assertTrustProxyDisjoint(config: Config): void {
  const auth = config.getPluginValue('auth') as
    | { trustedNetworks?: Record<string, readonly string[]> }
    | undefined;
  const trustedCidrs = Object.values(auth?.trustedNetworks ?? {}).flat();
  if (trustedCidrs.length === 0) {
    return;
  }

  for (const pluginName of config.pluginNames()) {
    const slice = config.getPluginValue(pluginName) as { trustProxy?: unknown } | undefined;
    if (!Array.isArray(slice?.trustProxy)) {
      continue;
    }
    for (const proxyCidr of slice.trustProxy as unknown[]) {
      for (const trustedCidr of trustedCidrs) {
        if (cidrsOverlap(
          String(proxyCidr),
          trustedCidr,
        )) {
          throw createError({
            name: 'TrustProxyOverlapsTrustedNetworkError',
            component: 'config',
            message:
              `${pluginName}.trustProxy range '${String(proxyCidr)}' overlaps `
              + `auth.trustedNetworks '${trustedCidr}' — a host in the overlap could forge a `
              + 'trusted client IP via X-Forwarded-For and escalate. trustProxy must list only '
              + 'the proxy hops, disjoint from any client (trustedNetworks) range.',
            metadata: {
              plugin: pluginName,
              proxyCidr: String(proxyCidr),
              trustedCidr,
            },
          });
        }
      }
    }
  }
}

// Overlap iff either network address falls inside the other block; malformed CIDRs → false.
function cidrsOverlap(
  a: string,
  b: string,
): boolean {
  let pa: ParsedCidr;
  let pb: ParsedCidr;
  try {
    pa = ipaddr.parseCIDR(a);
    pb = ipaddr.parseCIDR(b);
  } catch {
    return false;
  }
  return inBlock(
    pa[0],
    pb,
  ) || inBlock(
    pb[0],
    pa,
  );
}

function inBlock(
  addr: ParsedCidr[0],
  block: ParsedCidr,
): boolean {
  const [
    net,
    bits,
  ] = block;
  return addr.kind() === net.kind() && addr.match(
    net,
    bits,
  );
}
