import {
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { screens } from '@/api/resources';
import type {
  Channel,
  ScreenEntry,
} from '@/api/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { Select } from '@/components/ui/Select';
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
} from '@/routes/screens/context';

type Props = {
  list: ScreenEntry[] | undefined;
  channels: Channel[] | undefined;
};

export function ScreensCard(props: Props): JSX.Element {
  const actions = createActionRunner();
  const displaying = () => (props.list ?? []).filter((entry) => !isFlashEntry(entry));
  const options = () => (props.channels ?? []).map((channel) => ({ value: channel.name }));

  const switchChannel = (
    screen: string,
    channel: string,
  ) => actions.run(
    `switch:${screen}`,
    async () => {
      await screens.setChannel(
        screen,
        { channel },
      );
    },
  );
  const refresh = (screen: string) => actions.run(
    `refresh:${screen}`,
    () => screens.refresh(screen),
  );
  const clear = (screen: string) => actions.run(
    `clear:${screen}`,
    async () => {
      await screens.setChannel(
        screen,
        { channel: null },
      );
    },
  );
  const cancelFlash = (screen: string) => actions.run(
    `cancel-flash:${screen}`,
    async () => {
      await screens.cancelFlash(screen);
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
          Screens
        </PanelTitle>
        <PanelActions>
          <Button
            renderAs="link"
            layout="ghost"
            size="md"
            label="Display on a new screen"
            msIcon="add"
            href="/screens/new"
          />
        </PanelActions>
      </PanelHeader>
      <PanelBody>
        <Show when={actions.error()}>
          <Card tone="danger">{actions.error()}</Card>
        </Show>
        <Show
          when={displaying().length > 0}
          fallback={<PanelEmpty>Nothing is displayed. Pick a channel for a screen to get started.</PanelEmpty>}
        >
          <RowList>
            <For each={displaying()}>
              {(screen) => {
                const flash = () => findFlash(
                  props.list,
                  screen.name,
                );
                return (
                  <RowItem>
                    <RowMain>
                      <RowTitle href={`/screens/${encodeURIComponent(screen.name)}`}>{screen.name}</RowTitle>
                      <RowMeta>
                        {`showing ${screen.channel}`}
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
                      <Select
                        value={screen.channel}
                        options={options()}
                        onChange={(channel) => void switchChannel(
                          screen.name,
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
                          status={actions.status(`cancel-flash:${screen.name}`)}
                          onClick={() => void cancelFlash(screen.name)()}
                        />
                      </Show>
                      <Button
                        renderAs="button"
                        layout="ghost"
                        size="md"
                        msIcon="refresh"
                        title="Reload this screen"
                        status={actions.status(`refresh:${screen.name}`)}
                        onClick={() => void refresh(screen.name)()}
                      />
                      <Button
                        renderAs="button"
                        layout="ghost"
                        size="md"
                        msIcon="cancel_presentation"
                        title="Clear this screen"
                        status={actions.status(`clear:${screen.name}`)}
                        onClick={() => void clear(screen.name)()}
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
