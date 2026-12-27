import { useParams } from '@solidjs/router';
import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { entries } from '@/api/resources';
import type { Entry } from '@/api/resources';
import { EmptyState } from '@/components/detailView';
import {
  ListItem,
  ListItemDescription,
  ListItemSub,
  ListItemTitle,
  ResourceListLayout,
} from '@/components/listEditor';
import { Badge } from '@/components/ui/Badge';
import { asSchema } from '@/lib/jsonSchema';
import { entriesContext } from '@/routes/resource/context';
import {
  rowBadge,
  searchText,
} from '@/routes/resource/entryText';
import {
  pluralOf,
  usePages,
} from '@/routes/resource/pages';
import type { PagedResource } from '@/routes/resource/pages';

const DEFAULT_ICON = 'list_alt';

function Row(props: {
  resource: PagedResource;
  entry: Entry;
}): JSX.Element {
  const key = () => String(props.entry[props.resource.key]);
  const describes = () => 'description' in (asSchema(props.resource.create?.schema ?? props.resource.update?.schema).properties ?? {});
  const badge = () => rowBadge(
    props.entry,
    props.resource.page.summary,
  );
  return (
    <ListItem
      msIcon={props.resource.page.icon ?? DEFAULT_ICON}
      href={`/${props.resource.name}/${encodeURIComponent(key())}`}
    >
      <ListItemTitle>{key()}</ListItemTitle>
      <Show when={describes()}>
        <Show
          when={props.entry['description']}
          fallback={<ListItemDescription><i>No description</i></ListItemDescription>}
        >
          <ListItemDescription>{String(props.entry['description'])}</ListItemDescription>
        </Show>
      </Show>
      <Show when={badge()}>
        {(current) => (
          <ListItemSub>
            <Badge tone={current().tone}>{current().text}</Badge>
          </ListItemSub>
        )}
      </Show>
    </ListItem>
  );
}

/** The page of a resource that asked for one: its list, and the detail route beside it. */
export function ResourceLayout(props: { children?: JSX.Element }): JSX.Element {
  const params = useParams();
  const {
    pages,
    loading,
  } = usePages();
  const resource = () => pages().find((page) => page.name === params.resource);

  return (
    <Show
      when={resource()}
      fallback={<EmptyState>{loading() ? 'Loading…' : 'There is no page at this address.'}</EmptyState>}
      keyed
    >
      {(current) => (
        <ResourceListLayout
          context={entriesContext}
          fetch={entries(current.name).list}
          slices={[current.slice]}
          label={pluralOf(current.page)}
          basePath={`/${current.name}`}
          {...(current.create === undefined ? {} : { newHref: `/${current.name}/new` })}
          matches={(
            entry,
            term,
          ) => searchText(entry).includes(term)}
          item={(entry) => (
            <Row
              resource={current}
              entry={entry}
            />
          )}
        >
          {props.children}
        </ResourceListLayout>
      )}
    </Show>
  );
}

/** The resource of the current route. Only called below `ResourceLayout`, which renders nothing else until there is one. */
export function useResource(): () => PagedResource {
  const params = useParams();
  const { pages } = usePages();
  return () => {
    const resource = pages().find((page) => page.name === params.resource);
    if (resource === undefined) {
      throw new Error(`No generated page for '${params.resource ?? ''}'`);
    }
    return resource;
  };
}
