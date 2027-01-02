import { useParams } from '@solidjs/router';
import {
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { entries } from '@/api/resources';
import type { Entry } from '@/api/resources';
import { EmptyState } from '@/components/detailView';
import {
  ListItem,
  ListItemDescriptionLine,
  ListItemTitle,
  ResourceListLayout,
} from '@/components/listEditor';
import { Badge } from '@/components/ui/Badge';
import type { JsonSchema } from '@/lib/jsonSchema';
import { entriesContext } from '@/routes/resource/context';
import {
  fieldLabel,
  rowBadges,
  rowText,
  searchText,
} from '@/routes/resource/entryText';
import {
  CurrentPageContext,
  entrySchema,
  iconOf,
  pageSlices,
  pluralOf,
  usePages,
} from '@/routes/resource/pages';
import type { PagedResource } from '@/routes/resource/pages';
import { twc } from '@/styles/twc';

const Badges = twc(
  'span',
  `
    flex
    flex-wrap
    gap-1
  `,
);

function Row(props: {
  resource: PagedResource;
  entry: Entry;
  schema: JsonSchema;
}): JSX.Element {
  const key = () => String(props.entry[props.resource.key]);
  const badges = () => rowBadges(
    props.entry,
    props.resource.page.badges ?? [],
    props.schema,
  );
  return (
    <ListItem
      msIcon={iconOf(props.resource.page)}
      href={`/${props.resource.name}/${encodeURIComponent(key())}`}
    >
      <ListItemTitle>{key()}</ListItemTitle>
      <Show when={props.resource.page.text}>
        {(field) => (
          <ListItemDescriptionLine
            text={rowText(
              props.entry,
              field(),
            )}
            label={fieldLabel(
              props.schema,
              field(),
            )}
          />
        )}
      </Show>
      <Show when={badges().length > 0}>
        <Badges>
          <For each={badges()}>
            {(badge) => <Badge tone={badge.tone}>{badge.text}</Badge>}
          </For>
        </Badges>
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
        const schema = entrySchema(current);
        return (
          <CurrentPageContext.Provider value={current}>
            <ResourceListLayout
              context={entriesContext}
              fetch={entries(current.name).list}
              slices={pageSlices(current)}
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
                  schema={schema}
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
