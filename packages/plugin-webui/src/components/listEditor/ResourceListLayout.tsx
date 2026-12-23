import {
  A,
  useMatch,
} from '@solidjs/router';
import {
  createMemo,
  createSignal,
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import {
  DetailColumn,
  EmptyState,
} from '@/components/detailView';
import {
  ListColumn,
  ListGroupTitle,
  ListHeader,
  ListScroll,
  ListSearch,
} from '@/components/listEditor';
import { Button } from '@/components/ui/Button';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { createLiveResource } from '@/lib/createLiveResource';
import { groupItems } from '@/lib/groupItems';
import type { ResourceContext } from '@/lib/resourceContext';
import { twc } from '@/styles/twc';

const BackLink = twc(
  A,
  `
    flex
    @3xl/panes:hidden
    shrink-0
    items-center
    gap-1
    h-11
    px-3
    text-sm
    text-fg-muted
    no-underline
  `,
);

type Props<T> = {
  context: ResourceContext<T>;
  fetch: () => Promise<T[]>;
  slices: readonly string[];
  label: string;
  basePath: string;
  matches: (item: T, term: string) => boolean;
  item: (item: T) => JSX.Element;
  /** Puts items under a heading; `undefined` leaves an item above all headings. */
  groupOf?: (item: T) => string | undefined;
  newHref?: string;
  children?: JSX.Element;
};

export function ResourceListLayout<T>(props: Props<T>): JSX.Element {
  const list = createLiveResource(
    props.fetch,
    props.slices,
  );

  const [
    query,
    setQuery,
  ] = createSignal('');

  const atList = useMatch(() => props.basePath);

  const filtered = createMemo(() => {
    const term = query().trim().toLowerCase();
    const all = list() ?? [];
    return term === ''
      ? all
      : all.filter((item) => props.matches(
          item,
          term,
        ));
  });

  const groups = createMemo(() => groupItems(
    filtered(),
    (item) => props.groupOf?.(item),
  ));

  return (
    <props.context.Context.Provider value={{ list }}>
      <ListColumn isHiddenWhenNarrow={atList() === undefined}>
        <ListHeader>
          <ListSearch
            value={query()}
            placeholder={`Search ${props.label}…`}
            onInput={setQuery}
          />
          <Show when={props.newHref}>
            {(href) => (
              <Button
                renderAs="link"
                layout="primary"
                label="New"
                msIcon="add"
                size="md"
                href={href()}
              />
            )}
          </Show>
        </ListHeader>
        <ListScroll>
          <Show when={list.error}>
            <EmptyState>{`Failed to load ${props.label}.`}</EmptyState>
          </Show>
          <Show when={!list.error && !list.loading && (list()?.length ?? 0) === 0}>
            <EmptyState>{`No ${props.label} yet.`}</EmptyState>
          </Show>
          <Show when={!list.error && query().trim() !== '' && filtered().length === 0 && (list()?.length ?? 0) > 0}>
            <EmptyState>{`No ${props.label} match your search.`}</EmptyState>
          </Show>
          <For each={groups()}>
            {(group) => (
              <>
                <Show when={group.name}>
                  <ListGroupTitle>{group.name}</ListGroupTitle>
                </Show>
                <For each={group.items}>{(item) => props.item(item)}</For>
              </>
            )}
          </For>
        </ListScroll>
      </ListColumn>

      <DetailColumn isHiddenWhenNarrow={atList() !== undefined}>
        <BackLink href={props.basePath}>
          <MaterialSymbol
            size={24}
            symbol="chevron_left"
          />
          {`All ${props.label}`}
        </BackLink>
        {props.children}
      </DetailColumn>
    </props.context.Context.Provider>
  );
}
