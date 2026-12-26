import {
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { outputs } from '@/api/resources';
import type {
  Channel,
  OutputEntry,
} from '@/api/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { Picker } from '@/components/ui/Picker';
import { channelOptions } from '@/lib/channels';
import { createActionRunner } from '@/lib/createActionRunner';
import {
  Panel,
  PanelActions,
  PanelBody,
  PanelEmpty,
  PanelHeader,
  PanelTitle,
  RowControls,
  RowItem,
  RowList,
  RowMain,
  RowMeta,
  RowTitle,
} from '@/routes/dashboard/parts';
import {
  findFlash,
  isFlashEntry,
} from '@/routes/outputs/context';

type Props = {
  list: OutputEntry[] | undefined;
  channels: Channel[] | undefined;
};

export function OutputsCard(props: Props): JSX.Element {
  const actions = createActionRunner();
  const displaying = () => (props.list ?? []).filter((entry) => !isFlashEntry(entry));

  const switchChannel = (
    output: string,
    channel: string,
  ) => actions.run(
    `switch:${output}`,
    async () => {
      await outputs.setChannel(
        output,
        { channel },
      );
    },
  );
  const refresh = (output: string) => actions.run(
    `refresh:${output}`,
    () => outputs.refresh(output),
  );
  const clear = (output: string) => actions.run(
    `clear:${output}`,
    async () => {
      await outputs.setChannel(
        output,
        { channel: null },
      );
    },
  );
  const cancelFlash = (output: string) => actions.run(
    `cancel-flash:${output}`,
    async () => {
      await outputs.cancelFlash(output);
    },
  );

  return (
    <Panel span="two">
      <PanelHeader>
        <PanelTitle>
          <MaterialSymbol
            size={16}
            symbol="cast"
          />
          Outputs
        </PanelTitle>
        <PanelActions>
          <Button
            renderAs="link"
            layout="ghost"
            size="md"
            label="Display on a new output"
            msIcon="add"
            href="/outputs/new"
          />
        </PanelActions>
      </PanelHeader>
      <PanelBody>
        <Show when={actions.error()}>
          <Card tone="danger">{actions.error()}</Card>
        </Show>
        <Show
          when={displaying().length > 0}
          fallback={<PanelEmpty>Nothing is displayed. Pick a channel for an output to get started.</PanelEmpty>}
        >
          <RowList>
            <For each={displaying()}>
              {(output) => {
                const flash = () => findFlash(
                  props.list,
                  output.name,
                );
                return (
                  <RowItem>
                    <RowMain>
                      <RowTitle href={`/outputs/${encodeURIComponent(output.name)}`}>{output.name}</RowTitle>
                      <RowMeta>
                        {`showing ${output.channel}`}
                        <Show when={flash()}>
                          {(active) => (
                            <>
                              {' '}
                              <Badge tone="accent">{`flashing ${active().channel}`}</Badge>
                            </>
                          )}
                        </Show>
                      </RowMeta>
                    </RowMain>
                    <RowControls>
                      <Picker
                        value={output.channel}
                        options={channelOptions(
                          props.channels ?? [],
                          output.channel,
                        )}
                        onChange={(channel) => void switchChannel(
                          output.name,
                          channel,
                        )()}
                      />
                      <Show when={flash()}>
                        <Button
                          renderAs="button"
                          layout="ghost"
                          size="md"
                          msIcon="flash_off"
                          title="Cancel flash"
                          status={actions.status(`cancel-flash:${output.name}`)}
                          onClick={() => void cancelFlash(output.name)()}
                        />
                      </Show>
                      <Button
                        renderAs="button"
                        layout="ghost"
                        size="md"
                        msIcon="refresh"
                        title="Reload this output"
                        status={actions.status(`refresh:${output.name}`)}
                        onClick={() => void refresh(output.name)()}
                      />
                      <Button
                        renderAs="button"
                        layout="ghost"
                        size="md"
                        msIcon="cancel_presentation"
                        title="Clear this output"
                        status={actions.status(`clear:${output.name}`)}
                        onClick={() => void clear(output.name)()}
                      />
                    </RowControls>
                  </RowItem>
                );
              }}
            </For>
          </RowList>
        </Show>
      </PanelBody>
    </Panel>
  );
}
