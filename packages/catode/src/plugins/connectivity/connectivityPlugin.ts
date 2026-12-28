import { cmd } from '@/core/command';
import type {
  Plugin,
  PluginContext,
} from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import type { NotificationInput } from '@/plugins/notifications';
import { durationMs } from '@/schemas';
import { checkConnectivity } from './check';
import {
  connectivityConfigSchema,
  parseTarget,
} from './configSchema';
import type {
  ConnectivityConfig,
  ConnectivityState,
  ConnectivityStatus,
} from './types';

const CONNECT_TIMEOUT_MS = 5_000;
const NOTICE_ID = 'connectivity';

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

export const connectivityResource: ResourceDescriptor = {
  kind: 'singleton',
  name: 'connectivity',
  slice: 'connectivity',
  description: 'Whether the gateway\'s host reached the internet at the last check',
};

export const connectivityPlugin: Plugin<ConnectivityConfig> = {
  name: 'connectivity',
  dependencies: ['notifications'],
  configSchema: connectivityConfigSchema,
  resources: [connectivityResource],

  onRegister(context) {
    context.store.register<ConnectivityState>({
      name: 'connectivity',
      initialState: { status: 'unknown' },
      persistent: false,
      reducer: createReducer<ConnectivityState>({
        'connectivity:changed': (
          state,
          { status },
        ) => {
          state.status = status;
        },
      }),
    });
  },

  onStart(context) {
    const { every } = context.config;
    if (every === undefined) {
      return;
    }
    const targets = context.config.targets.map((target) => parseTarget(target)!);
    const stop = new AbortController();
    context.onCleanup(() => stop.abort());
    let checking = false;

    const check = async (): Promise<void> => {
      if (checking) {
        return;
      }
      checking = true;
      try {
        const status = await checkConnectivity(
          targets,
          CONNECT_TIMEOUT_MS,
          stop.signal,
        );
        if (stop.signal.aborted || status === currentStatus(context)) {
          return;
        }
        context.logger.info(
          { status },
          'connectivity: changed',
        );
        context.bus.emit(
          'connectivity:changed',
          { status },
        );
        await showNotice(
          context,
          status,
        );
      } finally {
        checking = false;
      }
    };

    const timer = setInterval(
      () => {
        check().catch((error: unknown) => {
          context.logger.error(
            { error },
            'connectivity: a check failed',
          );
        });
      },
      durationMs(every),
    );
    context.onCleanup(() => clearInterval(timer));
  },
};

function currentStatus(context: PluginContext<ConnectivityConfig>): ConnectivityStatus {
  return context.store.slice<ConnectivityState>('connectivity').get().status;
}

async function showNotice(
  context: PluginContext<ConnectivityConfig>,
  status: ConnectivityStatus,
): Promise<void> {
  const notice = NOTICES[status];
  await context.commands.execute(notice === undefined
    ? cmd(
        'notifications:cancel',
        { id: NOTICE_ID },
      )
    : cmd(
        'notifications:show',
        {
          id: NOTICE_ID,
          ...notice,
        },
      ));
}
