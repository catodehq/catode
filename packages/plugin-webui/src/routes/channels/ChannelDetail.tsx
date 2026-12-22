import {
  useNavigate,
  useParams,
} from '@solidjs/router';
import {
  createSignal,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { describeError } from '@/api/client';
import { channels } from '@/api/resources';
import {
  DetailBody,
  DetailHeader,
  DetailTitle,
  EmptyState,
} from '@/components/detailView';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChannelForm } from '@/routes/channels/ChannelForm';
import type { ChannelFormValues } from '@/routes/channels/ChannelForm';
import { useChannels } from '@/routes/channels/context';

export function ChannelDetail(): JSX.Element {
  const params = useParams();
  const navigate = useNavigate();
  const { list } = useChannels();

  const channel = () => list()?.find((c) => c.name === params.name);

  const [
    removeError,
    setRemoveError,
  ] = createSignal<string | null>(null);

  const save = async (values: ChannelFormValues): Promise<void> => {
    const {
      name,
      ...patch
    } = values;
    await channels.update(
      name,
      patch,
    );
  };

  const remove = async (channelName: string): Promise<void> => {
    setRemoveError(null);
    try {
      await channels.remove(channelName);
      navigate('/channels');
    } catch (err) {
      setRemoveError(describeError(err));
    }
  };

  return (
    <Show
      when={!list.loading}
      fallback={<EmptyState>Loading…</EmptyState>}
    >
      <Show
        when={channel()}
        fallback={<EmptyState>Channel not found.</EmptyState>}
        keyed
      >
        {(current) => (
          <>
            <DetailHeader>
              <DetailTitle>{current.name}</DetailTitle>
              <Button
                renderAs="button"
                layout="danger"
                label="Delete"
                size="md"
                msIcon="delete"
                onClick={() => void remove(current.name)}
              />
            </DetailHeader>
            <DetailBody>
              <Show when={removeError()}>
                <Card tone="danger">{removeError()}</Card>
              </Show>
              <ChannelForm
                initial={current}
                nameDisabled
                submitLabel="Save"
                onSubmit={save}
              />
            </DetailBody>
          </>
        )}
      </Show>
    </Show>
  );
}
