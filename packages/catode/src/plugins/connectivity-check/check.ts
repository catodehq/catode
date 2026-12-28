import { networkInterfaces } from 'node:os';
import ipaddr from 'ipaddr.js';
import { ping } from './ping';
import type { ConnectivityStatus } from './types';

type SystemInterfaces = ReturnType<typeof networkInterfaces>;

function anyAnswered(attempts: Promise<boolean>[]): Promise<boolean> {
  return new Promise((
    resolve,
    reject,
  ) => {
    let pending = attempts.length;
    for (const attempt of attempts) {
      attempt.then(
        (answered) => {
          pending -= 1;
          if (answered) {
            resolve(true);
          } else if (pending === 0) {
            resolve(false);
          }
        },
        reject,
      );
    }
  });
}

const isLinkLocal = (address: string): boolean => ipaddr.parse(address).range() === 'linkLocal';

/** Whether the host has an address that reaches beyond itself and its own link. */
export function hasNetworkAddress(system: SystemInterfaces = networkInterfaces()): boolean {
  return Object.values(system).some((addresses) => addresses?.some((address) => !address.internal
    && !isLinkLocal(address.address)));
}

export async function checkConnectivity(
  targets: string[],
  stop: AbortSignal,
  system?: SystemInterfaces,
): Promise<Exclude<ConnectivityStatus, 'unknown'>> {
  const answered = new AbortController();
  const signal = AbortSignal.any([
    stop,
    answered.signal,
  ]);
  try {
    const online = await anyAnswered(targets.map((target) => ping(
      target,
      signal,
    )));
    if (online) {
      return 'online';
    }
    return hasNetworkAddress(system) ? 'no-internet' : 'no-network';
  } finally {
    answered.abort();
  }
}
