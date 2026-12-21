import {
  createMemo,
  For,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import { styled } from 'solid-styled-components';
import { withBridgeAuthToken } from '@/bridgeUrl';
import { connectBridge } from './bridge';
import {
  BROWSER_DEFAULT_CONFIG,
  isElectron,
} from './env';
import {
  Layout,
  NoLayouts,
} from './Layout';
import { LockScreen } from './LockScreen';
import { Notifications } from './Notifications';
import {
  applyStateSync,
  bumpRefresh,
  setConnected,
  state,
} from './store';
import { zStatus } from './styles';

const DisconnectedBadge = styled.div`
  position: fixed;
  inset: 0;
  ${zStatus()}
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
  padding: 1rem;
  font-size: 0.85rem;
  color: #ff4444;
  pointer-events: none;

  span {
    background: rgba(0, 0, 0, 0.7);
    padding: 0.25rem 0.6rem;
    border-radius: 4px;
  }
`;

export function App() {
  const config = isElectron
    ? window.catode.config
    : BROWSER_DEFAULT_CONFIG;
  if (config === null) {
    return <div>Missing CLI config</div>;
  }

  onMount(() => {
    const disconnect = connectBridge({
      url: withBridgeAuthToken(
        config.bridgeUrl,
        config.token,
      ),
      reconnectDelayMs: config.reconnectMs,
      onMessage: (message) => {
        if (message.type === 'state_sync') {
          applyStateSync(message.payload);
        } else if (message.type === 'refresh') {
          bumpRefresh(message.payload.screen);
        }
      },
      onConnect: () => setConnected(true),
      onDisconnect: () => setConnected(false),
    });
    onCleanup(disconnect);
  });

  const visibleLayoutNames = createMemo(() =>
    Object.keys(state.layouts)
      .filter((name) => state.layouts[name]?.visible === true)
      .sort());

  const ranks = createMemo(() => {
    const ordered = visibleLayoutNames()
      .map((name) => ({
        name,
        order: state.layouts[name]?.order ?? 0,
      }))
      .sort((
        a,
        b,
      ) => a.order - b.order || a.name.localeCompare(b.name));
    return Object.fromEntries(ordered.map((
      layout,
      index,
    ) => [
      layout.name,
      index,
    ]));
  });

  return (
    <div class="root">
      <For each={visibleLayoutNames()}>
        {(name) => (
          <Layout
            name={name}
            rank={ranks()[name] ?? 0}
          />
        )}
      </For>
      <Show when={visibleLayoutNames().length === 0}>
        <NoLayouts />
      </Show>
      <Show when={!state.connected}>
        <DisconnectedBadge>
          <span>disconnected</span>
        </DisconnectedBadge>
      </Show>
      <Notifications emergency={false} />
      <Show when={state.lock.locked}>
        <LockScreen />
      </Show>
      <Notifications emergency={true} />
    </div>
  );
}
