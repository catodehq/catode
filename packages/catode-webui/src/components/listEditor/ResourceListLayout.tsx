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
  ListHeader,
  ListScroll,
  ListSearch,
} from '@/components/listEditor';
import { Button } from '@/components/ui/Button';
import { createLiveResource } from '@/lib/createLiveResource';
import type { ResourceContext } from '@/lib/resourceContext';

type Props<T> = {
  context: ResourceContext<T>;
  fetch: () => Promise<T[]>;
  slices: readonly string[];
  label: string;
  matches: (item: T, term: string) => boolean;
  item: (item: T) => JSX.Element;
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

  return (
    <props.context.Context.Provider value={{ list }}>
      <ListColumn>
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
          <For each={filtered()}>{(item) => props.item(item)}</For>
        </ListScroll>
      </ListColumn>

      <DetailColumn>{props.children}</DetailColumn>
    </props.context.Context.Provider>
  );
}
