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
  channels,
  screens,
} from '@/api/resources';
import {
  DetailBody,
  DetailHeader,
  DetailTitle,
  EmptyState,
} from '@/components/detailView';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CodeField } from '@/components/ui/CodeField';
import {
  Actions,
  SectionTitle,
  Stack,
} from '@/components/ui/flow';
import {
  Key,
  KeyValueList,
  Value,
} from '@/components/ui/KeyValue';
import { createActionRunner } from '@/lib/createActionRunner';
import { createLiveResource } from '@/lib/createLiveResource';
import { mappingToYaml } from '@/lib/yaml';
import {
  findFlash,
  useScreens,
} from '@/routes/screens/context';
import { DisplayForm } from '@/routes/screens/DisplayForm';
import type { DisplayFormValues } from '@/routes/screens/DisplayForm';

export function ScreenDetail(): JSX.Element {
  const params = useParams();
  const navigate = useNavigate();
  const { list } = useScreens();
  const channelList = createLiveResource(
    channels.list,
    ['channels'],
  );
  const actions = createActionRunner();

  const screen = () => list()?.find((entry) => entry.name === params.name);
  const flash = () => findFlash(
    list(),
    params.name ?? '',
  );

  const [
    mode,
    setMode,
  ] = createSignal<'display' | 'flash'>('display');

  const submit = async ({
    screen: name,
    body,
  }: DisplayFormValues): Promise<void> => {
    await screens.setChannel(
      name,
      body,
    );
  };

  const clear = (name: string) => actions.run(
    'clear',
    async () => {
      await screens.setChannel(
        name,
        { channel: null },
      );
      navigate('/screens');
    },
  );
  const refresh = (name: string) => actions.run(
    'refresh',
    () => screens.refresh(name),
  );
  const cancelFlash = (name: string) => actions.run(
    'cancel-flash',
    async () => {
      await screens.cancelFlash(name);
    },
  );

  return (
    <Show
      when={!list.loading}
      fallback={<EmptyState>Loading…</EmptyState>}
    >
      <Show
        when={screen()}
        fallback={<EmptyState>This screen isn't displaying anything.</EmptyState>}
        keyed
      >
        {(current) => (
          <>
            <DetailHeader>
              <DetailTitle>{current.name}</DetailTitle>
              <Actions>
                <Button
                  renderAs="button"
                  layout="secondary"
                  size="md"
                  label="Refresh"
                  msIcon="refresh"
                  status={actions.status('refresh')}
                  onClick={() => void refresh(current.name)()}
                />
                <Button
                  renderAs="button"
                  layout="danger"
                  size="md"
                  label="Clear"
                  msIcon="cancel_presentation"
                  status={actions.status('clear')}
                  onClick={() => void clear(current.name)()}
                />
              </Actions>
            </DetailHeader>
            <DetailBody>
              <Stack>
                <Show when={actions.error()}>
                  <Card tone="danger">{actions.error()}</Card>
                </Show>

                <Card>
                  <Stack>
                    <SectionTitle>Now showing</SectionTitle>
                    <KeyValueList>
                      <Key>Channel</Key>
                      <Value>{current.channel}</Value>
                    </KeyValueList>
                    <Show when={current.env && Object.keys(current.env).length > 0}>
                      <CodeField
                        label="Resolved env"
                        lang="yaml"
                        value={mappingToYaml(current.env)}
                        readOnly
                      />
                    </Show>
                  </Stack>
                </Card>

                <Show when={flash()}>
                  {(active) => (
                    <Card>
                      <Stack>
                        <SectionTitle>Flashing</SectionTitle>
                        <KeyValueList>
                          <Key>Channel</Key>
                          <Value>{active().channel}</Value>
                        </KeyValueList>
                        <Actions>
                          <Button
                            renderAs="button"
                            layout="secondary"
                            size="md"
                            label="Cancel flash"
                            msIcon="flash_off"
                            status={actions.status('cancel-flash')}
                            onClick={() => void cancelFlash(current.name)()}
                          />
                        </Actions>
                      </Stack>
                    </Card>
                  )}
                </Show>

                <Actions>
                  <Button
                    renderAs="button"
                    layout={mode() === 'display' ? 'primary' : 'ghost'}
                    size="md"
                    label="Display"
                    msIcon="play_arrow"
                    onClick={() => setMode('display')}
                  />
                  <Button
                    renderAs="button"
                    layout={mode() === 'flash' ? 'primary' : 'ghost'}
                    size="md"
                    label="Flash"
                    msIcon="bolt"
                    onClick={() => setMode('flash')}
                  />
                </Actions>

                <Show
                  when={channelList()}
                  fallback={<EmptyState>Loading channels…</EmptyState>}
                >
                  {(available) => (
                    <Show
                      when={mode()}
                      keyed
                    >
                      {(kind) => (
                        <DisplayForm
                          mode={kind}
                          channels={available()}
                          initialScreen={current.name}
                          screenDisabled
                          initialChannel={kind === 'display' ? current.channel : undefined}
                          initialEnv={kind === 'display' ? current.env : undefined}
                          onSubmit={submit}
                        />
                      )}
                    </Show>
                  )}
                </Show>
              </Stack>
            </DetailBody>
          </>
        )}
      </Show>
    </Show>
  );
}
