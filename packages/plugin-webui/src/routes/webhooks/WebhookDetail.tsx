import {
  useNavigate,
  useParams,
} from '@solidjs/router';
import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { webhooks } from '@/api/resources';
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
  SectionTitle,
  Stack,
} from '@/components/ui/flow';
import {
  Key,
  KeyValueList,
  Value,
} from '@/components/ui/KeyValue';
import { createActionRunner } from '@/lib/createActionRunner';
import { AutomationForm } from '@/routes/automation/AutomationForm';
import type { AutomationValues } from '@/routes/automation/AutomationForm';
import { useWebhooks } from '@/routes/webhooks/context';

export function WebhookDetail(): JSX.Element {
  const params = useParams();
  const navigate = useNavigate();
  const { list } = useWebhooks();
  const actions = createActionRunner();

  const entry = () => list()?.find((item) => item.name === params.name);

  const save = async (values: AutomationValues): Promise<void> => {
    const {
      name,
      ...patch
    } = values;
    await webhooks.update(
      name,
      {
        ...patch,
        description: patch.description ?? null,
      },
    );
  };

  const setEnabled = (
    name: string,
    enabled: boolean,
  ) => actions.run(
    'enabled',
    async () => {
      await webhooks.update(
        name,
        { enabled },
      );
    },
  );
  const trigger = (name: string) => actions.run(
    'trigger',
    () => webhooks.trigger(name),
  );
  const remove = (name: string) => actions.run(
    'delete',
    async () => {
      await webhooks.remove(name);
      navigate('/webhooks');
    },
  );

  return (
    <Show
      when={!list.loading}
      fallback={<EmptyState>Loading…</EmptyState>}
    >
      <Show
        when={entry()}
        fallback={<EmptyState>Webhook not found.</EmptyState>}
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
                  label="Trigger"
                  msIcon="play_arrow"
                  status={actions.status('trigger')}
                  isDisabled={!current.enabled}
                  onClick={() => void trigger(current.name)()}
                />
                <Button
                  renderAs="button"
                  layout="secondary"
                  size="md"
                  label={current.enabled ? 'Disable' : 'Enable'}
                  msIcon={current.enabled ? 'pause' : 'check_circle'}
                  status={actions.status('enabled')}
                  onClick={() => void setEnabled(
                    current.name,
                    !current.enabled,
                  )()}
                />
                <ConfirmButton
                  label="Delete"
                  msIcon="delete"
                  status={actions.status('delete')}
                  onConfirm={() => void remove(current.name)()}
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
                    <SectionTitle>Trigger</SectionTitle>
                    <KeyValueList>
                      <Key>POST</Key>
                      <Value>{webhooks.triggerUrl(current.name)}</Value>
                    </KeyValueList>
                  </Stack>
                </Card>
                <AutomationForm
                  withSchedule={false}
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
