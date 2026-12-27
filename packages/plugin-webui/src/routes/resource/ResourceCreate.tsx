import { useNavigate } from '@solidjs/router';
import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { entries } from '@/api/resources';
import type { Entry } from '@/api/resources';
import {
  DetailBody,
  DetailHeader,
  DetailTitle,
  EmptyState,
} from '@/components/detailView';
import { SchemaForm } from '@/components/schemaForm/SchemaForm';
import { asSchema } from '@/lib/jsonSchema';
import { useResource } from '@/routes/resource/ResourceLayout';

export function ResourceCreate(): JSX.Element {
  const navigate = useNavigate();
  const resource = useResource();

  const create = async (values: Entry): Promise<void> => {
    const {
      name,
      key,
    } = resource();
    const created = await entries(name).create(values);
    navigate(`/${name}/${encodeURIComponent(String(created[key]))}`);
  };

  return (
    <Show
      when={resource().create}
      fallback={<EmptyState>{`A ${resource().page.noun} cannot be created here.`}</EmptyState>}
      keyed
    >
      {(operation) => (
        <>
          <DetailHeader>
            <DetailTitle>{`New ${resource().page.noun}`}</DetailTitle>
          </DetailHeader>
          <DetailBody>
            <SchemaForm
              schema={asSchema(operation.schema)}
              value={{}}
              submitLabel={`Create ${resource().page.noun}`}
              fieldOf={(error) => (error.code.endsWith('_already_exists') ? resource().key : undefined)}
              onSubmit={create}
            />
          </DetailBody>
        </>
      )}
    </Show>
  );
}
