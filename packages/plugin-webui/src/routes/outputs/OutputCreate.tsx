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
import { useOutputs } from '@/routes/outputs/context';
import { DisplayForm } from '@/routes/outputs/DisplayForm';
import type { DisplayFormValues } from '@/routes/outputs/DisplayForm';

export function OutputCreate(): JSX.Element {
  const navigate = useNavigate();
  const { list: existing } = useOutputs();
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

  const outputError = (name: string): string | null => {
    if (name === '') {
      return 'Name the output';
    }
    return existing()?.some((entry) => entry.name === name)
      ? `An output named '${name}' already exists. Open it to change what it shows.`
      : null;
  };

  return (
    <>
      <DetailHeader>
        <DetailTitle>New output</DetailTitle>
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
              outputError={outputError}
              onSubmit={display}
            />
          )}
        </Show>
      </DetailBody>
    </>
  );
}
