// ipaddr.js is a CJS `export =` module; a namespace import leaves `ipaddr.parseCIDR`
// undefined at runtime through the ESM bundle interop — use the default import.
import ipaddr from 'ipaddr.js';
import { ROLES } from '@/core/auth';
import type { Role } from '@/core/auth';
import { createError } from '@/lib/errors';

export type TrustedNetworks = Record<Role, readonly string[]>;

export type TrustMatcher = (address: string) => Role | undefined;

// ReturnType avoids referencing `ipaddr.IPv4`/`IPv6` as namespace types (not surfaced by the default import).
type IpAddr = ReturnType<typeof ipaddr.parse>;
type ParsedCidr = ReturnType<typeof ipaddr.parseCIDR>;

export function buildTrustMatcher(trustedNetworks: TrustedNetworks): TrustMatcher {
  // ROLES is viewer→admin; reverse so admin matches first (most-privileged wins).
  const tiers = ([...ROLES].reverse()).map((role) => ({
    role,
    ranges: trustedNetworks[role].map(parseCidr),
  }));

  return (address) => {
    let parsed: IpAddr;
    try {
      parsed = ipaddr.process(address);
    } catch {
      return undefined;
    }
    for (const tier of tiers) {
      if (tier.ranges.some((range) => inRange(
        parsed,
        range,
      ))) {
        return tier.role;
      }
    }
    return undefined;
  };
}

function inRange(
  addr: IpAddr,
  cidr: ParsedCidr,
): boolean {
  const [
    net,
    bits,
  ] = cidr;
  // match() throws across address families.
  return addr.kind() === net.kind() && addr.match(
    net,
    bits,
  );
}

function parseCidr(cidr: string): ParsedCidr {
  try {
    return ipaddr.parseCIDR(cidr);
  } catch (cause) {
    throw createError({
      name: 'TrustedNetworkCidrInvalidError',
      message: `Invalid CIDR in auth.trustedNetworks: '${cidr}'`,
      cause,
      metadata: { cidr },
    });
  }
}
