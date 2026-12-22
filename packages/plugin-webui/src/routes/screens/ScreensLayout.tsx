import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { screens } from '@/api/resources';
import {
  ListItem,
  ListItemDescription,
  ListItemSub,
  ListItemTitle,
  ResourceListLayout,
} from '@/components/listEditor';
import { Badge } from '@/components/ui/Badge';
import {
  findFlash,
  isFlashEntry,
  screensContext,
  useScreens,
} from '@/routes/screens/context';

function FlashBadge(props: { screen: string }): JSX.Element {
  const { list } = useScreens();
  return (
    <Show when={findFlash(
      list(),
      props.screen,
    )}
    >
      {(flash) => <Badge tone="accent">{`flash: ${flash().channel}`}</Badge>}
    </Show>
  );
}

export function ScreensLayout(props: { children?: JSX.Element }): JSX.Element {
  return (
    <ResourceListLayout
      context={screensContext}
      fetch={screens.list}
      slices={['screens']}
      label="screens"
      newHref="/screens/new"
      matches={(
        screen,
        term,
      ) => screen.name.toLowerCase().includes(term) || screen.channel.toLowerCase().includes(term)}
      item={(screen) => (
        <Show when={!isFlashEntry(screen)}>
          <ListItem
            msIcon="cast"
            href={`/screens/${encodeURIComponent(screen.name)}`}
          >
            <ListItemTitle>{screen.name}</ListItemTitle>
            <ListItemDescription>{screen.channel}</ListItemDescription>
            <ListItemSub><FlashBadge screen={screen.name} /></ListItemSub>
          </ListItem>
        </Show>
      )}
    >
      {props.children}
    </ResourceListLayout>
  );
}
