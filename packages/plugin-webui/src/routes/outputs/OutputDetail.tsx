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
  outputs,
} from '@/api/resources';
import {
  DetailBody,
  DetailHeader,
  DetailTitle,
  EmptyState,
} from '@/components/detailView';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import {
  Actions,
  SectionTitle,
  Stack,
} from '@/components/ui/flow';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { Segmented } from '@/components/ui/Segmented';
import { Muted } from '@/components/ui/text';
import { createActionRunner } from '@/lib/createActionRunner';
import { createLiveResource } from '@/lib/createLiveResource';
import {
  findFlash,
  useOutputs,
} from '@/routes/outputs/context';
import { DisplayForm } from '@/routes/outputs/DisplayForm';
import type { DisplayFormValues } from '@/routes/outputs/DisplayForm';
import { NowShowing } from '@/routes/outputs/NowShowing';
import { OnScreen } from '@/routes/outputs/OnScreen';
import { twc } from '@/styles/twc';

type Mode = 'display' | 'flash';

const MODES = [
  {
    value: 'display',
    label: 'Display',
    msIcon: 'play_arrow',
  },
  {
    value: 'flash',
    label: 'Flash',
    msIcon: 'bolt',
  },
] as const;

const Split = twc(
  'div',
  `
    flex
    flex-col
    gap-4
    @3xl:flex-row
    @3xl:items-start
    @3xl:gap-6
  `,
);

const StatusPane = twc(
  'div',
  `
    flex
    flex-col
    gap-3
    min-w-0
    @3xl:order-last
    @3xl:flex-1
  `,
);

const DisplayPane = twc(
  'div',
  `
    min-w-0
    @3xl:flex-[1.15]
  `,
);

const FlashStrip = twc(
  'div',
  `
    flex
    items-center
    gap-3
    py-3
    pl-4
    pr-3
    rounded-xl
    bg-warn/10
  `,
);

const FlashIcon = twc(
  'div',
  `
    flex
    shrink-0
    text-warn
  `,
);

const FlashText = twc(
  'div',
  `
    flex
    flex-1
    flex-col
    min-w-0
  `,
);

const FlashTitle = twc(
  'span',
  `
    text-sm
    font-semibold
    text-warn
  `,
);

const FlashNote = twc(
  'span',
  `
    text-sm
    text-fg-muted
  `,
);

export function OutputDetail(): JSX.Element {
  const params = useParams();
  const navigate = useNavigate();
  const { list } = useOutputs();
  const channelList = createLiveResource(
    channels.list,
    ['channels'],
  );
  const actions = createActionRunner();

  const output = () => list()?.find((entry) => entry.name === params.name);
  const flash = () => findFlash(
    list(),
    params.name ?? '',
  );

  const [
    mode,
    setMode,
  ] = createSignal<Mode>('display');

  const submit = async ({
    output: name,
    body,
  }: DisplayFormValues): Promise<void> => {
    await outputs.setChannel(
      name,
      body,
    );
  };

  const clear = (name: string) => actions.run(
    'clear',
    async () => {
      await outputs.setChannel(
        name,
        { channel: null },
      );
      navigate('/outputs');
    },
  );
  const refresh = (name: string) => actions.run(
    'refresh',
    () => outputs.refresh(name),
  );
  const cancelFlash = (name: string) => actions.run(
    'cancel-flash',
    async () => {
      await outputs.cancelFlash(name);
    },
  );

  return (
    <Show
      when={!list.loading}
      fallback={<EmptyState>Loading…</EmptyState>}
    >
      <Show
        when={output()}
        fallback={<EmptyState>This output isn't displaying anything.</EmptyState>}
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
                  label="Reload page"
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

                <Split>
                  <StatusPane>
                    <NowShowing
                      output={current}
                      isLoading={channelList.loading}
                      channel={channelList()?.find((channel) => channel.name === current.channel)}
                    />
                    <Show when={flash()}>
                      {(active) => (
                        <FlashStrip>
                          <FlashIcon>
                            <MaterialSymbol
                              size={24}
                              symbol="bolt"
                            />
                          </FlashIcon>
                          <FlashText>
                            <FlashTitle>{`Flashing ${active().channel} on top`}</FlashTitle>
                            <FlashNote>{`Returns to ${current.channel} when the flash ends.`}</FlashNote>
                          </FlashText>
                          <Button
                            renderAs="button"
                            layout="secondary"
                            size="md"
                            label="Cancel flash"
                            status={actions.status('cancel-flash')}
                            onClick={() => void cancelFlash(current.name)()}
                          />
                        </FlashStrip>
                      )}
                    </Show>
                    <OnScreen output={current.name} />
                  </StatusPane>
                  <DisplayPane>
                    <Card>
                      <Stack>
                        <SectionTitle>Display</SectionTitle>
                        <Segmented
                          label="How to show it"
                          value={mode()}
                          options={MODES}
                          onChange={setMode}
                        />
                        <Muted>
                          {mode() === 'display'
                            ? `Replaces what ${current.name} shows, until you change it again.`
                            : `Shows a channel on top of ${current.channel} for a while, then returns to it.`}
                        </Muted>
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
                                  fixedOutput={current.name}
                                  initialChannel={kind === 'display' ? current.channel : undefined}
                                  initialVariables={kind === 'display' ? current.variables : undefined}
                                  onSubmit={submit}
                                />
                              )}
                            </Show>
                          )}
                        </Show>
                      </Stack>
                    </Card>
                  </DisplayPane>
                </Split>
              </Stack>
            </DetailBody>
          </>
        )}
      </Show>
    </Show>
  );
}
