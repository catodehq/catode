import {
  createEffect,
  createMemo,
  createSignal,
  on,
  Show,
} from 'solid-js';
import { styled } from 'solid-styled-components';
import { resolveContentUrl } from '@/bridgeUrl';
import { ChannelView } from '@/renderer/components/ChannelView';
import {
  bridgeUrl,
  host,
} from '@/renderer/env';
import { PlacementScope } from '@/renderer/PlacementScope';
import {
  state,
  syncedState,
} from '@/renderer/store';
import {
  fixedStyle,
  fullsizeStyle,
  levelOrder,
  zLevel,
} from '@/renderer/styles';
import type {
  LayerLevel,
  Layer as LayerState,
} from '@catode/catode/wire';
import { layerMessage } from './message';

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

const ChannelFrame = styled.div<{ $isHidden: boolean }>`
  ${fullsizeStyle()}
  visibility: ${({ $isHidden }) => ($isHidden ? 'hidden' : 'visible')};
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
  channel: string;
  variables: Record<string, unknown> | undefined;
}) {
  const channel = createMemo(() => state.channels[props.channel]);
  const [
    hasFailed,
    setFailed,
  ] = createSignal(false);

  return (
    <Show when={channel()}>
      {(activeChannel) => (
        <ChannelFrame $isHidden={hasFailed()}>
          <PlacementScope hidden={hasFailed()}>
            <StyledChannelView
              channel={activeChannel()}
              variables={props.variables}
              onLoaded={() => setFailed(false)}
              onFailed={() => setFailed(true)}
            />
          </PlacementScope>
        </ChannelFrame>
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
  // Drawn by the page, a background would be over the layer's own channel where channels are below the page.
  const background = (): string | undefined => (host.channelsBelowPage && layer()?.channel !== undefined
    ? undefined
    : layer()?.background);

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
          style={{ background: background() }}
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
              <PlacementScope
                frame={{
                  x: activeLayer().x,
                  y: activeLayer().y,
                  width: activeLayer().width,
                  height: activeLayer().height,
                }}
                order={levelOrder(
                  activeLayer().level,
                  props.rank,
                )}
              >
                <LayerChannel
                  channel={channel()}
                  variables={activeLayer().variables}
                />
              </PlacementScope>
            )}
          </Show>
        </Container>
      )}
    </Show>
  );
}
