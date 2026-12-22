import { useNavigate } from '@solidjs/router';
import {
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import {
  channels,
  outputs,
} from '@/api/resources';
import {
  DetailBody,
  DetailHeader,
  DetailTitle,
  EmptyState,
} from '@/components/detailView';
import { createLiveResource } from '@/lib/createLiveResource';
import { DisplayForm } from '@/routes/outputs/DisplayForm';
import type { DisplayFormValues } from '@/routes/outputs/DisplayForm';

export function OutputCreate(): JSX.Element {
  const navigate = useNavigate();
  const channelList = createLiveResource(
    channels.list,
    ['channels'],
  );

  const display = async ({
    output,
    body,
  }: DisplayFormValues): Promise<void> => {
    await outputs.setChannel(
      output,
      body,
    );
    navigate(`/outputs/${encodeURIComponent(output)}`);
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
