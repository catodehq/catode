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
import { managedChannels } from '@/api/resources';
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
import { isManaged } from '@/lib/channels';
import { ChannelForm } from '@/routes/channels/ChannelForm';
import type { ChannelFormValues } from '@/routes/channels/ChannelForm';
import { useChannels } from '@/routes/channels/context';
import { ProvidedChannel } from '@/routes/channels/ProvidedChannel';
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

  // The router hands params over still encoded, and a provided channel's name has a `:`.
  const channel = () => {
    const name = decodeURIComponent(params.name ?? '');
    return list()?.find((c) => c.name === name);
  };

  const [
    removeError,
    setRemoveError,
  ] = createSignal<string | null>(null);

  const save = async (values: ChannelFormValues): Promise<void> => {
    const {
      name,
      ...patch
    } = values;
    await managedChannels.update(
      name,
      {
        ...patch,
        description: patch.description ?? null,
        script: patch.script ?? null,
        css: patch.css ?? null,
        env: patch.env ?? null,
      },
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
      await managedChannels.remove(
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
              <Show when={isManaged(current)}>
                <ConfirmButton
                  label="Delete"
                  msIcon="delete"
                  onConfirm={() => void remove(current.name)}
                />
              </Show>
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
                <Show
                  when={isManaged(current)}
                  fallback={<ProvidedChannel channel={current} />}
                >
                  <ChannelForm
                    initial={current}
                    nameDisabled
                    submitLabel="Save"
                    onSubmit={save}
                  />
                </Show>
              </Stack>
            </DetailBody>
          </>
        )}
      </Show>
    </Show>
  );
}
