import type { JSX } from 'solid-js';
import { layouts } from '@/api/resources';
import {
  ListItem,
  ListItemDescription,
  ListItemSub,
  ListItemTitle,
  ResourceListLayout,
} from '@/components/listEditor';
import { Badge } from '@/components/ui/Badge';
import { countOf } from '@/lib/format';
import { layoutsContext } from '@/routes/layouts/context';

export function LayoutsLayout(props: { children?: JSX.Element }): JSX.Element {
  return (
    <ResourceListLayout
      context={layoutsContext}
      fetch={layouts.list}
      slices={['layouts']}
      label="layouts"
      basePath="/layouts"
      newHref="/layouts/new"
      matches={(
        layout,
        term,
      ) => layout.name.toLowerCase().includes(term)
        || Object.keys(layout.areas).some((area) => area.toLowerCase().includes(term))}
      item={(layout) => (
        <ListItem
          msIcon="dashboard_customize"
          href={`/layouts/${encodeURIComponent(layout.name)}`}
        >
          <ListItemTitle>{layout.name}</ListItemTitle>
          <ListItemDescription>
            {`${countOf(
              Object.keys(layout.areas).length,
              'area',
            )} · order ${layout.order.toString()}`}
          </ListItemDescription>
          <ListItemSub>
            <Badge tone={layout.visible ? 'on' : 'off'}>{layout.visible ? 'visible' : 'hidden'}</Badge>
          </ListItemSub>
        </ListItem>
      )}
    >
      {props.children}
    </ResourceListLayout>
  );
}
