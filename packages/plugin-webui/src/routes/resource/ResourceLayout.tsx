import { useParams } from '@solidjs/router';
import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { entries } from '@/api/resources';
import type { Entry } from '@/api/resources';
import { EmptyState } from '@/components/detailView';
import {
  ListItem,
  ListItemDescriptionLine,
  ListItemSub,
  ListItemTitle,
  ResourceListLayout,
} from '@/components/listEditor';
import { Badge } from '@/components/ui/Badge';
import { entriesContext } from '@/routes/resource/context';
import {
  rowBadge,
  searchText,
} from '@/routes/resource/entryText';
import {
  CurrentPageContext,
  entrySchema,
  iconOf,
  pluralOf,
  usePages,
} from '@/routes/resource/pages';
import type { PagedResource } from '@/routes/resource/pages';

function Row(props: {
  resource: PagedResource;
  entry: Entry;
  hasDescription: boolean;
}): JSX.Element {
  const key = () => String(props.entry[props.resource.key]);
  const badge = () => rowBadge(
    props.entry,
    props.resource.page.summary,
  );
  return (
    <ListItem
      msIcon={iconOf(props.resource.page)}
      href={`/${props.resource.name}/${encodeURIComponent(key())}`}
    >
      <ListItemTitle>{key()}</ListItemTitle>
      <Show when={props.hasDescription}>
        <ListItemDescriptionLine text={props.entry['description'] === undefined ? undefined : String(props.entry['description'])} />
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
      {(current) => {
        const hasDescription = 'description' in (entrySchema(current).properties ?? {});
        return (
          <CurrentPageContext.Provider value={current}>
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
                  hasDescription={hasDescription}
                />
              )}
            >
              {props.children}
            </ResourceListLayout>
          </CurrentPageContext.Provider>
        );
      }}
    </Show>
  );
}
