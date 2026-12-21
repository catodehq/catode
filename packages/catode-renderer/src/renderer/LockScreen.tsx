import {
  createEffect,
  createMemo,
  createSignal,
  on,
  Show,
} from 'solid-js';
import { styled } from 'solid-styled-components';
import type { ChannelError } from '@/renderer/errors';
import { state } from '@/renderer/store';
import { ChannelView } from './components/ChannelView';
import {
  fixedStyle,
  fullsizeStyle,
  zLockScreen,
} from './styles';
import {
  blueColor,
} from './styles/color';

const Container = styled.div`
  ${fixedStyle(
    0,
    0,
    100,
    100,
  )}
  ${zLockScreen()}

  background-color: ${blueColor};
`;

const StyledChannelView = styled(ChannelView)`
  ${fullsizeStyle()}
`;

export function LockScreen() {
  const channel = createMemo(() => {
    const lockChannelName = state.lock.channel;
    if (lockChannelName === undefined) {
      return undefined;
    }
    return state.channels[lockChannelName];
  });

  const env = createMemo(() => state.lock.env);

  const [
    failed,
    setFailed,
  ] = createSignal(false);

  // defer: skip the initial run so we don't reset on mount, only on channel changes.
  createEffect(on(
    channel,
    () => setFailed(false),
    { defer: true },
  ));

  const handleStartedLoading = (): void => {
    setFailed(false);
  };

  const handleFinishedLoading = (
    _channelName: string,
    error?: ChannelError,
  ): void => {
    if (error !== undefined) {
      setFailed(true);
    }
  };

  const handleCrashed = (): void => {
    setFailed(true);
  };

  const lockChannelFallback = (
    <div>
      LOCKED
    </div>
  );

  return (
    <Container>
      <Show
        when={!failed() && channel()}
        fallback={lockChannelFallback}
      >
        {(activeChannel) => (
          <StyledChannelView
            channel={activeChannel()}
            env={env()}
            sourceScreen="internal:lock"
            onStartedLoading={handleStartedLoading}
            onFinishedLoading={handleFinishedLoading}
            onCrashed={handleCrashed}
          />
        )}
      </Show>
    </Container>
  );
}
