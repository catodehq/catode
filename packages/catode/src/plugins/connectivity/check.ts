import { connect } from 'node:net';
import { networkInterfaces } from 'node:os';
import type { ConnectivityTarget } from './configSchema';
import type { ConnectivityStatus } from './types';

type SystemInterfaces = ReturnType<typeof networkInterfaces>;

export function canConnect(
  {
    host,
    port,
  }: ConnectivityTarget,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({
      host,
      port,
      timeout: timeoutMs,
      signal,
    });
    const finish = (connected: boolean): void => {
      socket.destroy();
      resolve(connected);
    };
    socket.once(
      'connect',
      () => finish(true),
    );
    socket.once(
      'timeout',
      () => finish(false),
    );
    socket.once(
      'error',
      () => finish(false),
    );
  });
}

function anyConnected(attempts: Promise<boolean>[]): Promise<boolean> {
  return new Promise((resolve) => {
    let pending = attempts.length;
    for (const attempt of attempts) {
      void attempt.then((connected) => {
        pending -= 1;
        if (connected) {
          resolve(true);
        } else if (pending === 0) {
          resolve(false);
        }
      });
    }
  });
}

export function hasNetworkAddress(system: SystemInterfaces = networkInterfaces()): boolean {
  return Object.values(system).some((addresses) => addresses?.some((address) => !address.internal));
}

export async function checkConnectivity(
  targets: ConnectivityTarget[],
  timeoutMs: number,
  stop: AbortSignal,
  system?: SystemInterfaces,
): Promise<Exclude<ConnectivityStatus, 'unknown'>> {
  const answered = new AbortController();
  const signal = AbortSignal.any([
    stop,
    answered.signal,
  ]);
  const online = await anyConnected(targets.map((target) => canConnect(
    target,
    timeoutMs,
    signal,
  )));
  answered.abort();
  if (online) {
    return 'online';
  }
  return hasNetworkAddress(system) ? 'no-internet' : 'no-network';
}
