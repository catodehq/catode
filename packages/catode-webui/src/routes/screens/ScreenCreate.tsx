import { useNavigate } from '@solidjs/router';
import {
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import {
  channels,
  screens,
} from '@/api/resources';
import {
  DetailBody,
  DetailHeader,
  DetailTitle,
  EmptyState,
} from '@/components/detailView';
import { createLiveResource } from '@/lib/createLiveResource';
import { DisplayForm } from '@/routes/screens/DisplayForm';
import type { DisplayFormValues } from '@/routes/screens/DisplayForm';

export function ScreenCreate(): JSX.Element {
  const navigate = useNavigate();
  const channelList = createLiveResource(
    channels.list,
    ['channels'],
  );

  const display = async ({
    screen,
    body,
  }: DisplayFormValues): Promise<void> => {
    await screens.setChannel(
      screen,
      body,
    );
    navigate(`/screens/${encodeURIComponent(screen)}`);
  };

  return (
    <>
      <DetailHeader>
        <DetailTitle>Display a channel</DetailTitle>
      </DetailHeader>
      <DetailBody>
        <Show
          when={channelList()}
          fallback={<EmptyState>Loading channels…</EmptyState>}
        >
          {(list) => (
            <DisplayForm
              mode="display"
              channels={list()}
              onSubmit={display}
            />
          )}
        </Show>
      </DetailBody>
    </>
  );
}
