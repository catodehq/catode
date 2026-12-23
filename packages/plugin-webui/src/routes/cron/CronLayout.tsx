import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { cron } from '@/api/resources';
import {
  ListItem,
  ListItemDescription,
  ListItemSub,
  ListItemTitle,
  ResourceListLayout,
} from '@/components/listEditor';
import { Badge } from '@/components/ui/Badge';
import { commandSummary } from '@/routes/automation/commandSummary';
import { cronContext } from '@/routes/cron/context';

export function CronLayout(props: { children?: JSX.Element }): JSX.Element {
  return (
    <ResourceListLayout
      context={cronContext}
      fetch={cron.list}
      slices={['cron']}
      label="crons"
      basePath="/cron"
      newHref="/cron/new"
      matches={(
        entry,
        term,
      ) => entry.name.toLowerCase().includes(term)
        || (entry.description?.toLowerCase().includes(term) ?? false)
        || entry.schedule.includes(term)
        || commandSummary(entry.command).toLowerCase().includes(term)}
      item={(entry) => (
        <ListItem
          msIcon="schedule"
          href={`/cron/${encodeURIComponent(entry.name)}`}
        >
          <ListItemTitle>{entry.name}</ListItemTitle>
          <Show
            when={entry.description}
            fallback={<ListItemDescription><i>No description</i></ListItemDescription>}
          >
            <ListItemDescription>{entry.description}</ListItemDescription>
          </Show>
          <ListItemSub>
            <Badge tone={entry.enabled ? 'on' : 'off'}>{entry.schedule}</Badge>
          </ListItemSub>
        </ListItem>
      )}
    >
      {props.children}
    </ResourceListLayout>
  );
}
