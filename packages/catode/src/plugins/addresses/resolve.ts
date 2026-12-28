import type { HostInfoState } from '@/plugins/host-info';
import type { Address } from './types';

const EVERY_INTERFACE = [
  '0.0.0.0',
  '::',
];

export const isLoopbackHost = (host: string): boolean => host === 'localhost' || host === '::1' || host.startsWith('127.');

/** The host to put into a URL for an address bound to every interface: the host's own address, or its name while it has none. */
export const reachableHost = (hostInfo: Pick<HostInfoState, 'hostname' | 'network'>): string =>
  hostInfo.network.primaryAddress ?? hostInfo.hostname;

export function urlOf(
  {
    protocol,
    host,
    port,
    path,
  }: Pick<Address, 'protocol' | 'host' | 'port' | 'path'>,
  reachable: string,
): string {
  const shown = EVERY_INTERFACE.includes(host) ? reachable : host;
  return `${protocol}://${shown.includes(':') ? `[${shown}]` : shown}:${String(port)}${path ?? ''}`;
}
