import { createCommand } from '@/core/command';
import type {
  Plugin,
  PluginContext,
} from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { setIntervalEvery } from '@/core/utils';
import type { NotificationInput } from '@/plugins/notifications';
import { durationMs } from '@/schemas';
import { checkConnectivity } from './check';
import { connectivityCheckConfigSchema } from './configSchema';
import { ping } from './ping';
import type {
  ConnectivityCheckConfig,
  ConnectivityCheckState,
  ConnectivityStatus,
} from './types';

const NAME = 'connectivity-check';
const LOOPBACK = '127.0.0.1';

const NOTICES: Partial<Record<ConnectivityStatus, NotificationInput>> = {
  'no-network': {
    title: 'No network connection',
    severity: 'error',
  },
  'no-internet': {
    title: 'No internet connection',
    severity: 'warning',
  },
};

export const connectivityCheckResource: ResourceDescriptor = {
  kind: 'singleton',
  name: NAME,
  slice: NAME,
  description: 'Result of the last internet connection check',
};

export const connectivityCheckPlugin: Plugin<ConnectivityCheckConfig> = {
  name: NAME,
  dependencies: ['notifications'],
  configSchema: connectivityCheckConfigSchema,
  resources: [connectivityCheckResource],
  checks: [
    {
      name: 'ping',
      async run({ config }) {
        if (config.every === undefined) {
          return {
            status: 'pass',
            message: `${NAME} is off`,
          };
        }
        const answered = await ping(
          LOOPBACK,
          new AbortController().signal,
        );
        return answered
          ? {
              status: 'pass',
              message: `ping gets an answer from ${LOOPBACK}`,
            }
          : {
              status: 'fail',
              message: `ping got no answer from ${LOOPBACK}, so no check can find the host online. The user of the gateway may not be allowed to ping.`,
            };
      },
    },
  ],

  onRegister(context) {
    context.store.register<ConnectivityCheckState>({
      name: NAME,
      initialState: { status: 'unknown' },
      persistent: false,
      reducer: createReducer<ConnectivityCheckState>({
        'connectivity-check:changed': (
          state,
          { status },
        ) => {
          state.status = status;
        },
      }),
    });
  },

  onStart(context) {
    const {
      every,
      targets,
    } = context.config;
    const everyMs = every === undefined ? undefined : durationMs(every);
    if (everyMs === undefined) {
      return;
    }
    const stop = new AbortController();
    context.onCleanup(() => stop.abort());
    let checking = false;
    let failing = false;

    const check = async (): Promise<void> => {
      const status = await checkConnectivity(
        targets,
        stop.signal,
      );
      failing = false;
      if (stop.signal.aborted || status === currentStatus(context)) {
        return;
      }
      context.logger.info(
        { status },
        'connectivity-check: changed',
      );
      context.bus.emit(
        'connectivity-check:changed',
        { status },
      );
      await showNotice(
        context,
        status,
      );
    };

    context.onCleanup(setIntervalEvery(
      everyMs,
      () => {
        if (checking) {
          return;
        }
        checking = true;
        check()
          .catch((error: unknown) => {
            if (!failing) {
              context.logger.error(
                { error },
                'connectivity-check: a check failed; the status stays as it is',
              );
            }
            failing = true;
          })
          .finally(() => {
            checking = false;
          });
      },
    ));
  },
};

function currentStatus(context: PluginContext<ConnectivityCheckConfig>): ConnectivityStatus {
  return context.store.slice<ConnectivityCheckState>(NAME).get().status;
}

async function showNotice(
  context: PluginContext<ConnectivityCheckConfig>,
  status: ConnectivityStatus,
): Promise<void> {
  const notice = NOTICES[status];
  await context.commands.execute(notice === undefined
    ? createCommand(
        'notifications:cancel',
        { id: NAME },
      )
    : createCommand(
        'notifications:show',
        {
          id: NAME,
          ...notice,
        },
      ));
}
