import { hostname } from 'node:os';
import { isDeepStrictEqual } from 'node:util';
import type { Logger } from '@/core/logger';
import type { PluginContext } from '@/core/plugin';
import { getCpuInfo } from './cpu';
import { gatherNetworkInfo } from './network';
import type {
  NetworkReading,
  NetworkWarning,
} from './network';
import { getOsInfo } from './os';
import { getSdCardInfo } from './sd';
import type {
  HostInfoConfig,
  HostInfoState,
} from './types';

export async function refreshNetwork(
  context: PluginContext<HostInfoConfig>,
  read: () => Promise<NetworkReading> = () => gatherNetworkInfo(
    context.config.network.interface,
    context.config.paths.route,
  ),
): Promise<void> {
  const {
    network,
    warnings,
  } = await read();
  if (isDeepStrictEqual(
    network,
    context.store.slice<HostInfoState>('host-info').get().network,
  )) {
    return;
  }
  logWarnings(
    context.logger,
    warnings,
  );
  context.logger.info(
    {
      primary: network.primary,
      addresses: network.interfaces.flatMap((iface) => iface.addresses.map((entry) => `${iface.name} ${entry.address}`)),
    },
    'host-info: network interfaces changed',
  );
  context.bus.emit(
    'host-info:network-changed',
    { network },
  );
}

function logWarnings(
  logger: Logger,
  warnings: NetworkWarning[],
): void {
  for (const warning of warnings) {
    logger.warn(
      warning.details,
      warning.message,
    );
  }
}

export async function gatherHostInfo(
  config: HostInfoConfig,
  deviceName: string,
  logger: Logger,
): Promise<HostInfoState> {
  const [
    os,
    cpu,
    sd,
    network,
  ] = await Promise.all([
    getOsInfo(logger),
    getCpuInfo(
      config.paths.cpuinfo,
      logger,
    ),
    getSdCardInfo(
      config.paths.cid,
      logger,
    ),
    gatherNetworkInfo(
      config.network.interface,
      config.paths.route,
    ),
  ]);
  logWarnings(
    logger,
    network.warnings,
  );
  return {
    name: deviceName,
    hostname: hostname(),
    os,
    cpu,
    sd,
    network: network.network,
  };
}
