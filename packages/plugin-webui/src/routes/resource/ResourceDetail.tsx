import {
  useNavigate,
  useParams,
} from '@solidjs/router';
import {
  createSignal,
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { ApiError } from '@/api/client';
import { entries } from '@/api/resources';
import type { Entry } from '@/api/resources';
import {
  DeleteRefused,
  DetailBody,
  DetailHeader,
  DetailTitle,
  EmptyState,
} from '@/components/detailView';
import { SchemaForm } from '@/components/schemaForm/SchemaForm';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CodeField } from '@/components/ui/CodeField';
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
import { Muted } from '@/components/ui/text';
import { createActionRunner } from '@/lib/createActionRunner';
import { asSchema } from '@/lib/jsonSchema';
import { mappingToYaml } from '@/lib/yaml';
import { useEntries } from '@/routes/resource/context';
import { patchFrom } from '@/routes/resource/entryText';
import { capitalized } from '@/routes/resource/pages';
import { useResource } from '@/routes/resource/ResourceLayout';

const actionLabel = (name: string): string => capitalized(name.replaceAll(
  '-',
  ' ',
));

export function ResourceDetail(): JSX.Element {
  const params = useParams();
  const navigate = useNavigate();
  const resource = useResource();
  const { list } = useEntries();
  const actions = createActionRunner();
  const api = () => entries(resource().name);

  // The router hands params over still encoded.
  const key = () => decodeURIComponent(params.key ?? '');
  const entry = () => list()?.find((item) => String(item[resource().key]) === key());
  const schema = () => asSchema(resource().create?.schema ?? resource().update?.schema);

  const [
    refusal,
    setRefusal,
  ] = createSignal<string | null>(null);

  const save = async (values: Entry): Promise<void> => {
    await api().update(
      key(),
      patchFrom(
        Object.keys(schema().properties ?? {}),
        resource().key,
        values,
      ),
    );
  };

  const remove = (force = false) => actions.run(
    'delete',
    async () => {
      setRefusal(null);
      try {
        await api().remove(
          key(),
          force,
        );
      } catch (err) {
        if (!force && resource().delete?.force === true && err instanceof ApiError && err.code === 'command_refused') {
          setRefusal(err.message);
          return;
        }
        throw err;
      }
      navigate(`/${resource().name}`);
    },
  );

  return (
    <Show
      when={!list.loading}
      fallback={<EmptyState>Loading…</EmptyState>}
    >
      <Show
        when={entry()}
        fallback={<EmptyState>{`There is no ${resource().page.noun} named '${key()}'.`}</EmptyState>}
        keyed
      >
        {(current) => (
          <>
            <DetailHeader>
              <DetailTitle>{key()}</DetailTitle>
              <Actions>
                <For each={resource().actions}>
                  {(action) => (
                    <Button
                      renderAs="button"
                      layout="secondary"
                      size="md"
                      label={actionLabel(action.name)}
                      msIcon="play_arrow"
                      status={actions.status(action.name)}
                      onClick={() => void actions.run(
                        action.name,
                        () => api().run(
                          key(),
                          action.name,
                        ),
                      )()}
                    />
                  )}
                </For>
                <Show when={resource().delete}>
                  <ConfirmButton
                    label="Delete"
                    msIcon="delete"
                    status={actions.status('delete')}
                    onConfirm={() => void remove()()}
                  />
                </Show>
              </Actions>
            </DetailHeader>
            <DetailBody>
              <Stack>
                <Show when={actions.error()}>
                  <Card tone="danger">{actions.error()}</Card>
                </Show>
                <Show when={refusal()}>
                  {(reasons) => (
                    <DeleteRefused
                      noun={resource().page.noun}
                      reasons={reasons()}
                      onForce={() => void remove(true)()}
                      onKeep={() => setRefusal(null)}
                    />
                  )}
                </Show>
                <Show
                  when={resource().update}
                  fallback={(
                    <CodeField
                      label={`This ${resource().page.noun} cannot be changed`}
                      lang="yaml"
                      value={mappingToYaml(current)}
                      readOnly
                    />
                  )}
                >
                  <SchemaForm
                    schema={schema()}
                    value={current}
                    submitLabel="Save"
                    readOnly={[resource().key]}
                    issuePrefix="patch"
                    onSubmit={save}
                  />
                </Show>
                <Show when={resource().actions.length > 0}>
                  <Card>
                    <Stack>
                      <SectionTitle>Actions</SectionTitle>
                      <For each={resource().actions}>
                        {(action) => (
                          <Stack>
                            <KeyValueList>
                              <Key>{actionLabel(action.name)}</Key>
                              <Value>
                                {`POST ${api().actionUrl(
                                  key(),
                                  action.name,
                                )}`}
                              </Value>
                            </KeyValueList>
                            <Show when={action.description}>
                              <Muted>{action.description}</Muted>
                            </Show>
                          </Stack>
                        )}
                      </For>
                    </Stack>
                  </Card>
                </Show>
              </Stack>
            </DetailBody>
          </>
        )}
      </Show>
    </Show>
  );
}
