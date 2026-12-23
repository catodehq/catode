import {
  useNavigate,
  useParams,
} from '@solidjs/router';
import {
  createSignal,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import {
  ApiError,
  describeError,
} from '@/api/client';
import { channels } from '@/api/resources';
import {
  DetailBody,
  DetailHeader,
  DetailTitle,
  EmptyState,
} from '@/components/detailView';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import {
  Actions,
  Stack,
} from '@/components/ui/flow';
import { ChannelForm } from '@/routes/channels/ChannelForm';
import type { ChannelFormValues } from '@/routes/channels/ChannelForm';
import { useChannels } from '@/routes/channels/context';
import { twc } from '@/styles/twc';

const RefusalTitle = twc(
  'strong',
  `
    font-semibold
    text-warn
  `,
);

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

  const [
    refusal,
    setRefusal,
  ] = createSignal<string | null>(null);

  const remove = async (
    channelName: string,
    force = false,
  ): Promise<void> => {
    setRemoveError(null);
    setRefusal(null);
    try {
      await channels.remove(
        channelName,
        force,
      );
      navigate('/channels');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'command_refused') {
        setRefusal(err.message);
      } else {
        setRemoveError(describeError(err));
      }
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
              <ConfirmButton
                label="Delete"
                msIcon="delete"
                onConfirm={() => void remove(current.name)}
              />
            </DetailHeader>
            <DetailBody>
              <Stack>
                <Show when={removeError()}>
                  <Card tone="danger">{removeError()}</Card>
                </Show>
                <Show when={refusal()}>
                  <Card tone="warn">
                    <Stack>
                      <RefusalTitle>This channel is in use</RefusalTitle>
                      <p>
                        {refusal()}
                        . Deleting it anyway removes it from there.
                      </p>
                      <Actions>
                        <Button
                          renderAs="button"
                          layout="danger-solid"
                          size="md"
                          msIcon="delete"
                          label="Delete anyway"
                          onClick={() => void remove(
                            current.name,
                            true,
                          )}
                        />
                        <Button
                          renderAs="button"
                          layout="secondary"
                          size="md"
                          label="Keep it"
                          onClick={() => setRefusal(null)}
                        />
                      </Actions>
                    </Stack>
                  </Card>
                </Show>
                <ChannelForm
                  initial={current}
                  nameDisabled
                  submitLabel="Save"
                  onSubmit={save}
                />
              </Stack>
            </DetailBody>
          </>
        )}
      </Show>
    </Show>
  );
}
