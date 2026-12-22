import { hostname } from 'node:os';
import { isDeepStrictEqual } from 'node:util';
import type { Logger } from '@/core/logger';
import type {
  Plugin,
  PluginContext,
} from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { hostInfoConfigSchema } from './configSchema';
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

export const hostInfoResource: ResourceDescriptor = {
  name: 'host-info',
  slice: 'host-info',
  kind: 'singleton',
  description: 'Host system info (OS, CPU, memory, SD card, current network interfaces)',
};

const NETWORK_POLL_MS = 10_000;

export const hostInfoPlugin: Plugin<HostInfoConfig> = {
  name: 'host-info',
  configSchema: hostInfoConfigSchema,
  resources: [hostInfoResource],

  async onRegister(context) {
    let info: HostInfoState;
    try {
      info = await gatherHostInfo(
        context.config,
        context.deviceName,
        context.logger,
      );
    } catch (cause) {
      throw context.createError({
        name: 'HostInfoGatheringFailedError',
        message: `Failed to gather host info: ${cause instanceof Error ? cause.message : String(cause)}`,
        cause,
      });
    }
    context.store.register<HostInfoState>({
      name: 'host-info',
      initialState: info,
      persistent: false,
      reducer: createReducer<HostInfoState>({
        'host-info:network-changed': (
          state,
          { network },
        ) => {
          state.network = network;
        },
      }),
    });
  },

  onStart(context) {
    let failing = false;
    const timer = setInterval(
      () => {
        refreshNetwork(context).then(
          () => {
            failing = false;
          },
          (err: unknown) => {
            if (!failing) {
              context.logger.warn(
                { err },
                'host-info: reading the network interfaces failed; keeping the last known state',
              );
            }
            failing = true;
          },
        );
      },
      NETWORK_POLL_MS,
    );
    context.onCleanup(() => clearInterval(timer));
  },
};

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
