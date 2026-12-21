import {
  createEffect,
  createMemo,
  createSignal,
  on,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { styled } from 'solid-styled-components';
import { ChannelView } from '@/renderer/components/ChannelView';
import { createChannelError } from '@/renderer/errors';
import type { ChannelError } from '@/renderer/errors';
import { state } from '@/renderer/store';
import { fullsizeStyle } from '@/renderer/styles';
import { ErrorIndicator } from './ErrorIndicator';
import { IdleOverlay } from './IdleIndicator';
import { LoadingIndicator } from './LoadingIndicator';

const Container = styled.div`
  ${fullsizeStyle()}
`;

const StyledChannelView = styled(ChannelView)`
  ${fullsizeStyle()}
`;

const ClickBarrier = styled.div`
  ${fullsizeStyle()}
  background-color: rgba(0, 0, 0, 0);
`;

type Props = {
  screen: string;
  idleName: string;
  flash?: boolean;
};

export function Screen(props: Props) {
  const screenEntry = createMemo(() => state.screens[props.screen]);
  const channel = createMemo(() => {
    const entry = screenEntry();
    if (entry === undefined) {
      return undefined;
    }
    return state.channels[entry.channel];
  });
  const env = createMemo(() => screenEntry()?.env);

  const [
    isLoading,
    setLoading,
  ] = createSignal(true);
  const [
    error,
    setError,
  ] = createSignal<ChannelError | null>(null);

  createEffect(on(
    channel,
    () => {
      setLoading(true);
      setError(null);
    },
    { defer: true },
  ));

  const handleStartedLoading = (): void => {
    setLoading(true);
    setError(null);
  };

  const handleFinishedLoading = (
    _channelName: string,
    err?: ChannelError,
  ): void => {
    setLoading(false);
    setError(err ?? null);
  };

  const handleCrashed = (channelName: string): void => {
    setLoading(false);
    setError(createChannelError({
      name: 'ChannelCrashedError',
      message: `Channel '${channelName}' renderer process crashed`,
      description: 'ERR_RENDER_PROCESS_GONE',
    }));
  };

  const idleFallback = (): JSX.Element => {
    if (props.flash === true) {
      return null;
    }
    return (
      <IdleOverlay
        name={props.idleName}
        screen={props.screen}
      />
    );
  };

  return (
    <Container>
      <Show
        when={channel()}
        fallback={idleFallback()}
      >
        {(activeChannel) => (
          <StyledChannelView
            channel={activeChannel()}
            env={env()}
            sourceScreen={props.screen}
            onStartedLoading={handleStartedLoading}
            onFinishedLoading={handleFinishedLoading}
            onCrashed={handleCrashed}
          />
        )}
      </Show>
      <Show when={props.flash !== true && channel() !== undefined}>
        <LoadingIndicator isActive={isLoading()} />
      </Show>
      <Show when={props.flash !== true}>
        <ErrorIndicator
          isActive={error() !== null}
          code={error() === null ? '' : String(error()?.code ?? '')}
          description={error()?.description ?? ''}
          message={error()?.message ?? ''}
        />
      </Show>
      <Show when={channel() !== undefined && channel()?.interactive !== true}>
        <ClickBarrier />
      </Show>
    </Container>
  );
}
