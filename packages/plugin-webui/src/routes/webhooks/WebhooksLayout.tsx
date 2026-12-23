import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { webhooks } from '@/api/resources';
import {
  ListItem,
  ListItemDescription,
  ListItemSub,
  ListItemTitle,
  ResourceListLayout,
} from '@/components/listEditor';
import { Badge } from '@/components/ui/Badge';
import { commandSummary } from '@/routes/automation/commandSummary';
import { webhooksContext } from '@/routes/webhooks/context';

export function WebhooksLayout(props: { children?: JSX.Element }): JSX.Element {
  return (
    <ResourceListLayout
      context={webhooksContext}
      fetch={webhooks.list}
      slices={['webhooks']}
      label="webhooks"
      basePath="/webhooks"
      newHref="/webhooks/new"
      matches={(
        entry,
        term,
      ) => entry.name.toLowerCase().includes(term)
        || (entry.description?.toLowerCase().includes(term) ?? false)
        || commandSummary(entry.command).toLowerCase().includes(term)}
      item={(entry) => (
        <ListItem
          msIcon="webhook"
          href={`/webhooks/${encodeURIComponent(entry.name)}`}
        >
          <ListItemTitle>{entry.name}</ListItemTitle>
          <Show
            when={entry.description}
            fallback={<ListItemDescription><i>No description</i></ListItemDescription>}
          >
            <ListItemDescription>{entry.description}</ListItemDescription>
          </Show>
          <ListItemSub>
            <Badge tone={entry.enabled ? 'on' : 'off'}>{entry.enabled ? 'enabled' : 'disabled'}</Badge>
          </ListItemSub>
        </ListItem>
      )}
    >
      {props.children}
    </ResourceListLayout>
  );
}
