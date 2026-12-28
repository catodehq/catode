import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { createError } from '@/lib/errors';

export const DEFAULT_ROUTE_PATH = '/proc/net/route';

// `family` is coerced to string for stable wire shape across @types/node versions.
export type NetworkAddress = {
  family: string;
  address: string;
  netmask: string;
  mac: string;
  cidr: string | null;
};

export type NetworkInterface = {
  name: string;
  primary: boolean;
  addresses: NetworkAddress[];
};

export type NetworkInfo = {
  interfaces: NetworkInterface[];
  primary: string | null;
  /** The address to reach this host at: the primary interface's IPv4 address, else one of its that is not link-local. */
  primaryAddress: string | null;
};

export type NetworkWarning = {
  message: string;
  details: Record<string, unknown>;
};

// Warnings are returned, not logged: the caller reads repeatedly and decides when one is news.
export type NetworkReading = {
  network: NetworkInfo;
  warnings: NetworkWarning[];
};

type SystemInterfaces = ReturnType<typeof networkInterfaces>;

export async function gatherNetworkInfo(
  configInterface: string | undefined,
  routePath: string | undefined,
  system: SystemInterfaces = networkInterfaces(),
): Promise<NetworkReading> {
  const warnings: NetworkWarning[] = [];
  const raw = listExternalInterfaces(system);
  const primary = await detectPrimaryInterface(
    raw.map((iface) => iface.name),
    configInterface,
    routePath,
    warnings,
  );
  const interfaces: NetworkInterface[] = raw.map((iface) => ({
    ...iface,
    primary: iface.name === primary,
  }));
  return {
    network: {
      interfaces,
      primary,
      primaryAddress: reachableAddress(interfaces.find((iface) => iface.primary)?.addresses ?? []),
    },
    warnings,
  };
}

const isLinkLocal = (address: string): boolean => address.startsWith('169.254.') || /^fe[89ab]/i.test(address);

function reachableAddress(addresses: NetworkAddress[]): string | null {
  const reachable = addresses.filter((entry) => !isLinkLocal(entry.address));
  return (reachable.find((entry) => entry.family === 'IPv4') ?? reachable[0])?.address ?? null;
}

function listExternalInterfaces(system: SystemInterfaces): Array<{ name: string;
  addresses: NetworkAddress[]; }> {
  const out: Array<{ name: string;
    addresses: NetworkAddress[]; }> = [];
  for (const [
    name,
    list,
  ] of Object.entries(system)) {
    if (!list) {
      continue;
    }
    const external = list.filter((entry) => !entry.internal);
    if (external.length === 0) {
      continue;
    }
    out.push({
      name,
      addresses: external.map((entry) => ({
        family: String(entry.family),
        address: entry.address,
        netmask: entry.netmask,
        mac: entry.mac,
        cidr: entry.cidr,
      })),
    });
  }
  return out;
}

async function detectPrimaryInterface(
  candidates: string[],
  configInterface: string | undefined,
  routePath: string | undefined,
  warnings: NetworkWarning[],
): Promise<string | null> {
  if (candidates.length === 0) {
    return null;
  }
  if (configInterface !== undefined) {
    if (candidates.includes(configInterface)) {
      return configInterface;
    }
    warnings.push({
      message: 'host-info: configured primary interface not found; falling back to auto-detection',
      details: {
        configInterface,
        candidates,
      },
    });
  }
  const fromRoute = await readDefaultRouteInterface(
    routePath,
    warnings,
  );
  if (fromRoute !== null && candidates.includes(fromRoute)) {
    return fromRoute;
  }
  return pickByNameHeuristic(candidates);
}

async function readDefaultRouteInterface(
  routePath: string | undefined,
  warnings: NetworkWarning[],
): Promise<string | null> {
  const path = routePath ?? DEFAULT_ROUTE_PATH;
  let content: string;
  try {
    content = await readFile(
      path,
      'utf8',
    );
  } catch (error) {
    if (routePath !== undefined) {
      throw createError({
        name: 'HostInfoRouteUnreadableError',
        message: `Configured paths.route '${path}' could not be read`,
        cause: error,
        metadata: { path },
      });
    }
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    warnings.push({
      message: 'host-info: failed to read route table source',
      details: {
        error,
        path,
      },
    });
    return null;
  }
  return parseDefaultRouteInterface(content);
}

// Destination `00000000` = 0.0.0.0 (default route); column 6 is the metric.
export function parseDefaultRouteInterface(content: string): string | null {
  const lines = content.split(/\r?\n/).slice(1); // skip header
  const defaults: Array<{ iface: string;
    metric: number; }> = [];
  for (const line of lines) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 7) {
      continue;
    }
    if (cols[1] !== '00000000') {
      continue;
    }
    const metric = Number.parseInt(
      cols[6]!,
      10,
    );
    defaults.push({
      iface: cols[0]!,
      metric: Number.isFinite(metric) ? metric : 0,
    });
  }
  if (defaults.length === 0) {
    return null;
  }
  defaults.sort((
    a,
    b,
  ) => a.metric - b.metric);
  return defaults[0]!.iface;
}

export function pickByNameHeuristic(candidates: string[]): string | null {
  if (candidates.length === 0) {
    return null;
  }
  const tier = (name: string): number => {
    if (/^(?:eth|enp|eno|ens|enx)/.test(name)) {
      return 0; // wired
    }
    if (/^(?:wlan|wlp|wlx)/.test(name)) {
      return 1; // wireless
    }
    if (/^(?:tun|tap|docker|br-|virbr|veth|wg)/.test(name)) {
      return 3; // virtual / VPN
    }
    return 2; // unknown
  };
  const sorted = [...candidates].sort((
    a,
    b,
  ) => {
    const diff = tier(a) - tier(b);
    if (diff !== 0) {
      return diff;
    }
    return a.localeCompare(b);
  });
  return sorted[0] ?? null;
}
