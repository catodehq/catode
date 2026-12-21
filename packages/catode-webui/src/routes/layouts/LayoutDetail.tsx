import {
  useNavigate,
  useParams,
} from '@solidjs/router';
import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { layouts } from '@/api/resources';
import type { LayoutInput } from '@/api/types';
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
  Stack,
} from '@/components/ui/flow';
import { createActionRunner } from '@/lib/createActionRunner';
import { useLayouts } from '@/routes/layouts/context';
import { LayoutForm } from '@/routes/layouts/LayoutForm';

export function LayoutDetail(): JSX.Element {
  const params = useParams();
  const navigate = useNavigate();
  const { list } = useLayouts();
  const actions = createActionRunner();

  const layout = () => list()?.find((entry) => entry.name === params.name);

  const save = async (values: LayoutInput): Promise<void> => {
    const {
      name,
      ...patch
    } = values;
    await layouts.update(
      name,
      patch,
    );
  };

  const setVisible = (
    name: string,
    visible: boolean,
  ) => actions.run(
    'visible',
    async () => {
      await layouts.update(
        name,
        { visible },
      );
    },
  );

  const remove = (name: string) => actions.run(
    'delete',
    async () => {
      await layouts.remove(name);
      navigate('/layouts');
    },
  );

  return (
    <Show
      when={!list.loading}
      fallback={<EmptyState>Loading…</EmptyState>}
    >
      <Show
        when={layout()}
        fallback={<EmptyState>Layout not found.</EmptyState>}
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
                  label={current.visible ? 'Hide' : 'Show'}
                  msIcon={current.visible ? 'visibility_off' : 'visibility'}
                  status={actions.status('visible')}
                  onClick={() => void setVisible(
                    current.name,
                    !current.visible,
                  )()}
                />
                <Button
                  renderAs="button"
                  layout="danger"
                  size="md"
                  label="Delete"
                  msIcon="delete"
                  status={actions.status('delete')}
                  onClick={() => void remove(current.name)()}
                />
              </Actions>
            </DetailHeader>
            <DetailBody>
              <Stack>
                <Show when={actions.error()}>
                  <Card tone="danger">{actions.error()}</Card>
                </Show>
                <LayoutForm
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
