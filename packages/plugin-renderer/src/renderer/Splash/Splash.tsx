import {
  createMemo,
  For,
  Show,
} from 'solid-js';
import { styled } from 'solid-styled-components';
import { bridgeUrl } from '@/renderer/env';
import {
  state,
  syncedState,
} from '@/renderer/store';
import { zSplash } from '@/renderer/styles';
import {
  blueColor,
  redColor,
  whiteColor,
} from '@/renderer/styles/color';
import type { StateSyncPayload } from '@catode/catode/wire';
import { splashVisible } from './splashVisibility';

const Container = styled.div`
  position: fixed;
  inset: 0;
  ${zSplash()}
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 5vmin;
  padding: 8vmin;
  background: rgb(14, 18, 26);
  color: ${whiteColor};
  font-family: sans-serif;
  pointer-events: none;
`;

const Title = styled.div`
  font-size: 11vmin;
  font-weight: bold;
  line-height: 1.1;
  overflow-wrap: anywhere;
`;

const Rows = styled.div`
  display: grid;
  grid-template-columns: max-content 1fr;
  column-gap: 5vmin;
  row-gap: 2.5vmin;
  align-items: baseline;
  font-size: 5.5vmin;

  @media (orientation: portrait) {
    grid-template-columns: 1fr;
    row-gap: 1vmin;
  }
`;

const Label = styled.div`
  color: ${blueColor};
  font-weight: bold;
  text-transform: uppercase;
  font-size: 0.7em;
  letter-spacing: 0.05em;

  @media (orientation: portrait) {
    margin-top: 3vmin;
  }
`;

const Value = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: 1em;
  font-family: monospace;
  overflow-wrap: anywhere;
`;

const Note = styled.span<{ $warn?: boolean }>`
  font-family: sans-serif;
  font-size: 0.7em;
  white-space: nowrap;
  color: ${({ $warn }) => ($warn === true ? redColor : blueColor)};
`;

type Props = { rendererName: string };

export function Splash(props: Props) {
  const synced = (): Partial<StateSyncPayload> => syncedState();
  const hostInfo = () => synced()['host-info'];
  const pages = createMemo(() => Object.values(synced().addresses ?? {})
    .filter((address) => address.ui)
    .sort((
      a,
      b,
    ) => a.name.localeCompare(b.name)));

  return (
    <Show when={splashVisible()}>
      <Container>
        <Title>
          {props.rendererName}
          @
          {hostInfo()?.name ?? 'unknown'}
        </Title>
        <Rows>
          <Label>Renderer</Label>
          <Value>{props.rendererName}</Value>
          <Label>Gateway</Label>
          <Value>
            {bridgeUrl}
            <Note $warn={!state.connected}>{state.connected ? 'connected' : 'not connected'}</Note>
          </Value>
          <Show when={hostInfo()}>
            {(host) => (
              <>
                <Label>Host</Label>
                <Value>
                  {host().hostname}
                  <Show when={host().network.primaryAddress}>
                    {(address) => <Note>{address()}</Note>}
                  </Show>
                </Value>
                <For each={pages()}>
                  {(page) => (
                    <>
                      <Label>{page.title}</Label>
                      <Value>
                        {page.url}
                        <Show when={page.localOnly}>
                          <Note>
                            on
                            {' '}
                            {host().hostname}
                            {' '}
                            only
                          </Note>
                        </Show>
                      </Value>
                    </>
                  )}
                </For>
              </>
            )}
          </Show>
        </Rows>
      </Container>
    </Show>
  );
}
