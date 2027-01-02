import {
  createMemo,
  For,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import { styled } from 'solid-styled-components';
import { withBridgeAuthToken } from '@/bridgeUrl';
import { isTargetedRenderer } from '@/rendererTarget';
import { connectBridge } from './bridge';
import { createElementOrder } from './elementOrder';
import {
  host,
  rendererConfig,
} from './env';
import { Layers } from './Layers';
import {
  Layout,
  NoLayouts,
} from './Layout';
import { rankByOrder } from './rankByOrder';
import {
  hideSplashAfterFirstState,
  showSplashFor,
  Splash,
} from './Splash';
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
  const config = rendererConfig;
  if (config === null) {
    return <div>Missing CLI config</div>;
  }

  onMount(() => {
    const bridge = connectBridge({
      url: withBridgeAuthToken(
        config.bridgeUrl,
        config.token,
      ),
      reconnectDelayMs: config.reconnectMs,
      onMessage: (message) => {
        host.onBridgeMessage?.(
          message,
          bridge.send,
        );
        if (message.type === 'state_sync') {
          applyStateSync(message.payload);
          hideSplashAfterFirstState();
        } else if (message.type === 'refresh') {
          bumpRefresh(message.payload.output);
        } else if (message.type === 'identify' && isTargetedRenderer(
          message.payload,
          config.rendererName,
        )) {
          showSplashFor(message.payload.durationMs);
        }
      },
      onConnect: () => setConnected(true),
      onDisconnect: () => setConnected(false),
    });
    onCleanup(bridge.disconnect);
  });

  const visibleLayoutNames = createElementOrder(() =>
    Object.keys(state.layouts).filter((name) => state.layouts[name]?.visible === true));

  const ranks = createMemo(() => rankByOrder(visibleLayoutNames().flatMap((name) => state.layouts[name] ?? [])));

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
      <Layers />
      <Splash rendererName={config.rendererName} />
    </div>
  );
}
