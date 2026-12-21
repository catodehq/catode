import {
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import {
  cron,
  webhooks,
} from '@/api/resources';
import type {
  Cron,
  Webhook,
} from '@/api/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { createActionRunner } from '@/lib/createActionRunner';
import { commandSummary } from '@/routes/automation/commandSummary';
import {
  Panel,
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

type Props = {
  crons: Cron[] | undefined;
  webhooks: Webhook[] | undefined;
};

export function AutomationCard(props: Props): JSX.Element {
  const actions = createActionRunner();
  const fire = (name: string) => actions.run(
    `cron:${name}`,
    () => cron.fire(name),
  );
  const trigger = (name: string) => actions.run(
    `webhook:${name}`,
    () => webhooks.trigger(name),
  );
  const empty = () => (props.crons?.length ?? 0) === 0 && (props.webhooks?.length ?? 0) === 0;

  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>
          <MaterialSymbol
            size={16}
            symbol="bolt"
          />
          Automation
        </PanelTitle>
      </PanelHeader>
      <PanelBody>
        <Show when={actions.error()}>
          <Card tone="danger">{actions.error()}</Card>
        </Show>
        <Show
          when={!empty()}
          fallback={<PanelEmpty>No crons or webhooks defined yet.</PanelEmpty>}
        >
          <RowList>
            <For each={props.crons ?? []}>
              {(entry) => (
                <RowItem>
                  <RowMain>
                    <RowTitle href={`/cron/${encodeURIComponent(entry.name)}`}>{entry.name}</RowTitle>
                    <RowMeta>{`${entry.schedule} · ${commandSummary(entry.command)}`}</RowMeta>
                  </RowMain>
                  <RowControls>
                    <Badge tone={entry.enabled ? 'on' : 'off'}>{entry.enabled ? 'cron' : 'cron · off'}</Badge>
                    <Button
                      renderAs="button"
                      layout="ghost"
                      size="md"
                      msIcon="play_arrow"
                      title="Fire now"
                      status={actions.status(`cron:${entry.name}`)}
                      onClick={() => void fire(entry.name)()}
                    />
                  </RowControls>
                </RowItem>
              )}
            </For>
            <For each={props.webhooks ?? []}>
              {(entry) => (
                <RowItem>
                  <RowMain>
                    <RowTitle href={`/webhooks/${encodeURIComponent(entry.name)}`}>{entry.name}</RowTitle>
                    <RowMeta>{commandSummary(entry.command)}</RowMeta>
                  </RowMain>
                  <RowControls>
                    <Badge tone={entry.enabled ? 'on' : 'off'}>{entry.enabled ? 'webhook' : 'webhook · off'}</Badge>
                    <Button
                      renderAs="button"
                      layout="ghost"
                      size="md"
                      msIcon="play_arrow"
                      title="Trigger"
                      status={actions.status(`webhook:${entry.name}`)}
                      isDisabled={!entry.enabled}
                      onClick={() => void trigger(entry.name)()}
                    />
                  </RowControls>
                </RowItem>
              )}
            </For>
          </RowList>
        </Show>
      </PanelBody>
    </Panel>
  );
}
