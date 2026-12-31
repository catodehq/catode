import {
  createMemo,
  createSignal,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { styled } from 'solid-styled-components';
import { ChannelView } from '@/renderer/components/ChannelView';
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
  output: string;
  idleName: string;
  flash?: boolean;
};

export function Output(props: Props) {
  const outputEntry = createMemo(() => state.outputs[props.output]);
  const channel = createMemo(() => {
    const entry = outputEntry();
    if (entry === undefined) {
      return undefined;
    }
    return state.channels[entry.channel];
  });
  const variables = createMemo(() => outputEntry()?.variables);

  const [
    isLoading,
    setLoading,
  ] = createSignal(true);
  const [
    error,
    setError,
  ] = createSignal<ChannelError | null>(null);

  const handleStartedLoading = (): void => {
    setLoading(true);
    setError(null);
  };

  const handleLoaded = (): void => {
    setLoading(false);
    setError(null);
  };

  const handleFailed = (
    _channelName: string,
    channelError: ChannelError,
  ): void => {
    setLoading(false);
    setError(channelError);
  };

  const idleFallback = (): JSX.Element => {
    if (props.flash === true) {
      return null;
    }
    return (
      <IdleOverlay
        name={props.idleName}
        output={props.output}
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
            variables={variables()}
            sourceOutput={props.output}
            onStartedLoading={handleStartedLoading}
            onLoaded={handleLoaded}
            onFailed={handleFailed}
          />
        )}
      </Show>
      <Show when={props.flash !== true && channel() !== undefined}>
        <LoadingIndicator isActive={isLoading()} />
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
