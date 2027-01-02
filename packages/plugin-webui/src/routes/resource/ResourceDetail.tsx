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
import { mappingToYaml } from '@/lib/yaml';
import { useEntries } from '@/routes/resource/context';
import {
  computedRows,
  nameLabel,
  patchFrom,
  storedPart,
} from '@/routes/resource/entryText';
import type { ComputedRow } from '@/routes/resource/entryText';
import {
  editSchema,
  patchFields,
  useResource,
} from '@/routes/resource/pages';
import { twc } from '@/styles/twc';

const MultilineValue = twc(
  Value,
  `
    whitespace-pre-wrap
  `,
);

function DescribedRow(props: {
  label: string;
  text: string;
  description?: string | undefined;
}): JSX.Element {
  return (
    <Stack>
      <KeyValueList>
        <Key>{props.label}</Key>
        <MultilineValue>{props.text}</MultilineValue>
      </KeyValueList>
      <Show when={props.description}>
        <Muted>{props.description}</Muted>
      </Show>
    </Stack>
  );
}

function ComputedFields(props: { rows: ComputedRow[] }): JSX.Element {
  return (
    <Show when={props.rows.length > 0}>
      <Card>
        <Stack>
          <For each={props.rows}>
            {(row) => <DescribedRow {...row} />}
          </For>
        </Stack>
      </Card>
    </Show>
  );
}

export function ResourceDetail(): JSX.Element {
  const params = useParams();
  const navigate = useNavigate();
  const resource = useResource();
  const { list } = useEntries();
  const actions = createActionRunner();
  const api = entries(resource.name);
  const fields = patchFields(resource);

  // The router hands params over still encoded.
  const key = () => decodeURIComponent(params.key ?? '');
  const entry = () => {
    const wanted = key();
    return list()?.find((item) => String(item[resource.key]) === wanted);
  };

  const [
    refusal,
    setRefusal,
  ] = createSignal<string | null>(null);

  const save = async (values: Entry): Promise<void> => {
    await api.update(
      key(),
      patchFrom(
        fields,
        values,
      ),
    );
  };

  const remove = (force = false) => actions.run(
    'delete',
    async () => {
      setRefusal(null);
      try {
        await api.remove(
          key(),
          force,
        );
      } catch (err) {
        if (!force && resource.delete?.force === true && err instanceof ApiError && err.code === 'command_refused') {
          setRefusal(err.message);
          return;
        }
        throw err;
      }
      navigate(`/${resource.name}`);
    },
  );

  return (
    <Show
      when={!list.loading}
      fallback={<EmptyState>Loading…</EmptyState>}
    >
      <Show
        when={entry()}
        fallback={<EmptyState>{`There is no ${resource.page.noun} named '${key()}'.`}</EmptyState>}
        keyed
      >
        {(current) => (
          <>
            <DetailHeader>
              <DetailTitle>{key()}</DetailTitle>
              <Actions>
                <For each={resource.actions}>
                  {(action) => (
                    <Button
                      renderAs="button"
                      layout="secondary"
                      size="md"
                      label={nameLabel(action.name)}
                      status={actions.status(action.name)}
                      onClick={() => void actions.run(
                        action.name,
                        () => api.run(
                          key(),
                          action.name,
                        ),
                      )()}
                    />
                  )}
                </For>
                <Show when={resource.delete}>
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
                      noun={resource.page.noun}
                      reasons={reasons()}
                      onForce={() => void remove(true)()}
                      onKeep={() => setRefusal(null)}
                    />
                  )}
                </Show>
                <ComputedFields rows={computedRows(
                  current,
                  resource.computed,
                )}
                />
                <Show
                  when={resource.update}
                  fallback={(
                    <CodeField
                      label={`This ${resource.page.noun} cannot be changed`}
                      lang="yaml"
                      value={mappingToYaml(storedPart(
                        current,
                        resource.computed,
                      ))}
                      readOnly
                    />
                  )}
                >
                  <SchemaForm
                    schema={editSchema(resource)}
                    value={current}
                    submitLabel="Save"
                    onSubmit={save}
                  />
                </Show>
                <Show when={resource.actions.length > 0}>
                  <Card>
                    <Stack>
                      <SectionTitle>Actions</SectionTitle>
                      <For each={resource.actions}>
                        {(action) => (
                          <DescribedRow
                            label={nameLabel(action.name)}
                            text={`POST ${api.actionUrl(
                              key(),
                              action.name,
                            )}`}
                            description={action.description}
                          />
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
