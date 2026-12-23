import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { scripts } from '@/api/resources';
import {
  ListItem,
  ListItemDescription,
  ListItemSub,
  ListItemTitle,
  ResourceListLayout,
} from '@/components/listEditor';
import { Badge } from '@/components/ui/Badge';
import { countOf } from '@/lib/format';
import { scriptsContext } from '@/routes/scripts/context';

export function ScriptsLayout(props: { children?: JSX.Element }): JSX.Element {
  return (
    <ResourceListLayout
      context={scriptsContext}
      fetch={scripts.list}
      slices={['scripts']}
      label="scripts"
      basePath="/scripts"
      newHref="/scripts/new"
      matches={(
        script,
        term,
      ) => script.name.toLowerCase().includes(term)
        || (script.description?.toLowerCase().includes(term) ?? false)
        || script.steps.some((step) => Object.keys(step).some((command) => command.includes(term)))}
      item={(script) => (
        <ListItem
          msIcon="playlist_play"
          href={`/scripts/${encodeURIComponent(script.name)}`}
        >
          <ListItemTitle>{script.name}</ListItemTitle>
          <Show
            when={script.description}
            fallback={<ListItemDescription><i>No description</i></ListItemDescription>}
          >
            <ListItemDescription>{script.description}</ListItemDescription>
          </Show>
          <ListItemSub>
            <Badge>
              {countOf(
                script.steps.length,
                'step',
              )}
            </Badge>
          </ListItemSub>
        </ListItem>
      )}
    >
      {props.children}
    </ResourceListLayout>
  );
}
