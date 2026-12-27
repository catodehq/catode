import {
  createEffect,
  createMemo,
  createSignal,
  on,
  onCleanup,
  Show,
} from 'solid-js';
import { styled } from 'solid-styled-components';
import { resolveContentUrl } from '@/bridgeUrl';
import { ChannelView } from '@/renderer/components/ChannelView';
import { bridgeUrl } from '@/renderer/env';
import type { ChannelError } from '@/renderer/errors';
import {
  state,
  syncedState,
} from '@/renderer/store';
import {
  fixedStyle,
  fullsizeStyle,
  zLevel,
} from '@/renderer/styles';
import type {
  LayerLevel,
  Layer as LayerState,
} from '@catode/catode/wire';
import { layerMessage } from './message';

const CHANNEL_RETRY_MS = 30_000;

const Container = styled.div<{
  $x: number;
  $y: number;
  $width: number;
  $height: number;
  $level: LayerLevel;
  $rank: number;
  $interactive: boolean;
}>`
  ${({
    $x,
    $y,
    $width,
    $height,
  }) => fixedStyle(
    $x,
    $y,
    $width,
    $height,
  )}
  ${({
    $level,
    $rank,
  }) => zLevel(
    $level,
    $rank,
  )}
  isolation: isolate;
  overflow: hidden;
  pointer-events: ${({ $interactive }) => ($interactive ? 'auto' : 'none')};
`;

const Frame = styled.iframe`
  ${fullsizeStyle()}
  width: 100%;
  height: 100%;
  border: none;
`;

const StyledChannelView = styled(ChannelView)`
  ${fullsizeStyle()}
`;

function LayerPage(props: {
  layer: LayerState;
  page: string;
}) {
  let frame: HTMLIFrameElement | undefined;
  const url = createMemo(() => resolveContentUrl(
    props.page,
    bridgeUrl,
  ));
  const message = createMemo(() => JSON.stringify(layerMessage(
    props.layer,
    syncedState(),
  )));

  const post = (): void => {
    frame?.contentWindow?.postMessage(
      JSON.parse(message()),
      new URL(url()).origin,
    );
  };

  createEffect(on(
    message,
    post,
    { defer: true },
  ));

  return (
    <Frame
      src={url()}
      sandbox="allow-scripts allow-same-origin"
      onLoad={(event) => {
        frame = event.currentTarget;
        post();
      }}
    />
  );
}

function LayerChannel(props: {
  layer: string;
  channel: string;
  env: Record<string, unknown> | undefined;
}) {
  const channel = createMemo(() => state.channels[props.channel]);
  const [
    hasFailed,
    setFailed,
  ] = createSignal(false);
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  const fail = (): void => {
    clearTimeout(retryTimer);
    setFailed(true);
    retryTimer = setTimeout(
      () => setFailed(false),
      CHANNEL_RETRY_MS,
    );
  };

  createEffect(on(
    channel,
    () => {
      clearTimeout(retryTimer);
      setFailed(false);
    },
    { defer: true },
  ));
  onCleanup(() => clearTimeout(retryTimer));

  const handleFinishedLoading = (
    _channelName: string,
    error?: ChannelError,
  ): void => {
    if (error !== undefined) {
      fail();
    }
  };

  return (
    <Show when={hasFailed() ? undefined : channel()}>
      {(activeChannel) => (
        <StyledChannelView
          channel={activeChannel()}
          env={props.env}
          sourceOutput={`layer:${props.layer}`}
          onFinishedLoading={handleFinishedLoading}
          onCrashed={fail}
        />
      )}
    </Show>
  );
}

type Props = {
  name: string;
  rank: number;
};

export function Layer(props: Props) {
  const layer = createMemo(() => state.layers[props.name]);

  return (
    <Show when={layer()}>
      {(activeLayer) => (
        <Container
          $x={activeLayer().x}
          $y={activeLayer().y}
          $width={activeLayer().width}
          $height={activeLayer().height}
          $level={activeLayer().level}
          $rank={props.rank}
          $interactive={activeLayer().interactive}
          style={{ background: activeLayer().background ?? 'transparent' }}
        >
          <Show when={activeLayer().page}>
            {(page) => (
              <LayerPage
                layer={activeLayer()}
                page={page()}
              />
            )}
          </Show>
          <Show when={activeLayer().channel}>
            {(channel) => (
              <LayerChannel
                layer={props.name}
                channel={channel()}
                env={activeLayer().env}
              />
            )}
          </Show>
        </Container>
      )}
    </Show>
  );
}
