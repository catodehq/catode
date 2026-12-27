import {
  useNavigate,
  useParams,
} from '@solidjs/router';
import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { scripts } from '@/api/resources';
import type {
  ScriptInput,
  ScriptRun,
} from '@/api/types';
import {
  DetailBody,
  DetailHeader,
  DetailTitle,
  EmptyState,
} from '@/components/detailView';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import {
  Actions,
  Row,
  SectionTitle,
  Stack,
} from '@/components/ui/flow';
import {
  Key,
  KeyValueList,
  Value,
} from '@/components/ui/KeyValue';
import { Muted } from '@/components/ui/text';
import { createActionRunner } from '@/lib/createActionRunner';
import { createLiveResource } from '@/lib/createLiveResource';
import { formatDuration } from '@/lib/format';
import { useScripts } from '@/routes/scripts/context';
import { ScriptForm } from '@/routes/scripts/ScriptForm';

const RUN_TONE = {
  running: 'accent',
  success: 'on',
  error: 'danger',
  stopped: 'off',
} as const;

function LastRun(props: { run: ScriptRun | undefined }): JSX.Element {
  return (
    <Card>
      <Stack>
        <Row>
          <SectionTitle>Last run</SectionTitle>
          <Show when={props.run}>
            {(run) => <Badge tone={RUN_TONE[run().status]}>{run().status}</Badge>}
          </Show>
        </Row>
        <Show
          when={props.run}
          fallback={<Muted>Not run since the gateway started.</Muted>}
        >
          {(run) => (
            <KeyValueList>
              <Key>Started</Key>
              <Value>{new Date(run().startedAt).toLocaleString()}</Value>
              <Show when={run().finishedAt}>
                {(finishedAt) => (
                  <>
                    <Key>Took</Key>
                    <Value>{formatDuration(finishedAt() - run().startedAt)}</Value>
                  </>
                )}
              </Show>
              <Show when={run().error}>
                {(error) => (
                  <>
                    <Key>{`Failed at step ${(error().stepIndex + 1).toString()}`}</Key>
                    <Value>{error().message}</Value>
                  </>
                )}
              </Show>
            </KeyValueList>
          )}
        </Show>
      </Stack>
    </Card>
  );
}

export function ScriptDetail(): JSX.Element {
  const params = useParams();
  const navigate = useNavigate();
  const { list } = useScripts();
  const actions = createActionRunner();
  const runs = createLiveResource(
    scripts.runs,
    ['script-runs'],
  );

  const script = () => list()?.find((item) => item.name === params.name);
  const run = () => runs()?.find((item) => item.name === params.name);
  const isRunning = () => run()?.status === 'running';

  const save = async (values: ScriptInput): Promise<void> => {
    const {
      name,
      ...patch
    } = values;
    await scripts.update(
      name,
      {
        ...patch,
        description: patch.description ?? null,
      },
    );
  };

  const start = (name: string) => actions.run(
    'run',
    () => scripts.run(name),
  );
  const stop = (name: string) => actions.run(
    'run',
    () => scripts.stop(name),
  );
  const remove = (name: string) => actions.run(
    'delete',
    async () => {
      await scripts.remove(name);
      navigate('/scripts');
    },
  );

  return (
    <Show
      when={!list.loading}
      fallback={<EmptyState>Loading…</EmptyState>}
    >
      <Show
        when={script()}
        fallback={<EmptyState>Script not found.</EmptyState>}
        keyed
      >
        {(current) => (
          <>
            <DetailHeader>
              <DetailTitle>{current.name}</DetailTitle>
              <Actions>
                <Show
                  when={isRunning()}
                  fallback={(
                    <Button
                      renderAs="button"
                      layout="secondary"
                      size="md"
                      label="Run"
                      msIcon="play_arrow"
                      status={actions.status('run')}
                      onClick={() => void start(current.name)()}
                    />
                  )}
                >
                  <Button
                    renderAs="button"
                    layout="secondary"
                    size="md"
                    label="Stop"
                    msIcon="stop"
                    status={actions.status('run')}
                    onClick={() => void stop(current.name)()}
                  />
                </Show>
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
                <LastRun run={run()} />
                <ScriptForm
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
