import {
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { layouts } from '@/api/resources';
import type { Layout } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { Toggle } from '@/components/ui/Toggle';
import { createActionRunner } from '@/lib/createActionRunner';
import { countOf } from '@/lib/format';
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

type Props = {
  list: Layout[] | undefined;
};

const byOrder = (
  a: Layout,
  b: Layout,
): number => b.order - a.order || a.name.localeCompare(b.name);

export function LayoutsCard(props: Props): JSX.Element {
  const actions = createActionRunner();

  const setVisible = (
    name: string,
    visible: boolean,
  ) => actions.run(
    `visible:${name}`,
    async () => {
      await layouts.update(
        name,
        { visible },
      );
    },
  );

  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>
          <MaterialSymbol
            size={16}
            symbol="dashboard_customize"
          />
          Layouts
        </PanelTitle>
        <PanelActions>
          <Button
            renderAs="link"
            layout="ghost"
            size="md"
            msIcon="add"
            title="New layout"
            href="/layouts/new"
          />
        </PanelActions>
      </PanelHeader>
      <PanelBody>
        <Show when={actions.error()}>
          <Card tone="danger">{actions.error()}</Card>
        </Show>
        <Show
          when={(props.list?.length ?? 0) > 0}
          fallback={<PanelEmpty>No layouts. The renderer shows nothing until one is visible.</PanelEmpty>}
        >
          <RowList>
            <For each={[...(props.list ?? [])].sort(byOrder)}>
              {(layout) => (
                <RowItem>
                  <RowMain>
                    <RowTitle href={`/layouts/${encodeURIComponent(layout.name)}`}>{layout.name}</RowTitle>
                    <RowMeta>
                      {`${countOf(
                        Object.keys(layout.areas).length,
                        'area',
                      )} · order ${layout.order.toString()} · ${Object.values(layout.areas).map((area) => area.output).join(', ')}`}
                    </RowMeta>
                  </RowMain>
                  <RowControls>
                    <Toggle
                      checked={layout.visible}
                      label={layout.visible ? `Hide ${layout.name}` : `Show ${layout.name}`}
                      disabled={actions.pending() === `visible:${layout.name}`}
                      onChange={(visible) => void setVisible(
                        layout.name,
                        visible,
                      )()}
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
