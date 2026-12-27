import {
  useNavigate,
  useParams,
} from '@solidjs/router';
import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { cron } from '@/api/resources';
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
import { createActionRunner } from '@/lib/createActionRunner';
import { AutomationForm } from '@/routes/automation/AutomationForm';
import type { AutomationValues } from '@/routes/automation/AutomationForm';
import { useCron } from '@/routes/cron/context';

export function CronDetail(): JSX.Element {
  const params = useParams();
  const navigate = useNavigate();
  const { list } = useCron();
  const actions = createActionRunner();

  const entry = () => list()?.find((item) => item.name === params.name);

  const save = async (values: AutomationValues): Promise<void> => {
    const {
      name,
      ...patch
    } = values;
    await cron.update(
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
      await cron.update(
        name,
        { enabled },
      );
    },
  );
  const fire = (name: string) => actions.run(
    'fire',
    () => cron.fire(name),
  );
  const remove = (name: string) => actions.run(
    'delete',
    async () => {
      await cron.remove(name);
      navigate('/cron');
    },
  );

  return (
    <Show
      when={!list.loading}
      fallback={<EmptyState>Loading…</EmptyState>}
    >
      <Show
        when={entry()}
        fallback={<EmptyState>Cron not found.</EmptyState>}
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
                  label="Fire now"
                  msIcon="play_arrow"
                  status={actions.status('fire')}
                  onClick={() => void fire(current.name)()}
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
                <AutomationForm
                  withSchedule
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
