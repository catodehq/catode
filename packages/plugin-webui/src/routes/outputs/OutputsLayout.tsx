import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { outputs } from '@/api/resources';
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
  outputsContext,
  useOutputs,
} from '@/routes/outputs/context';

function FlashBadge(props: { output: string }): JSX.Element {
  const { list } = useOutputs();
  return (
    <Show when={findFlash(
      list(),
      props.output,
    )}
    >
      {(flash) => <Badge tone="accent">{`flash: ${flash().channel}`}</Badge>}
    </Show>
  );
}

export function OutputsLayout(props: { children?: JSX.Element }): JSX.Element {
  return (
    <ResourceListLayout
      context={outputsContext}
      fetch={outputs.list}
      slices={['outputs']}
      label="outputs"
      basePath="/outputs"
      newHref="/outputs/new"
      matches={(
        output,
        term,
      ) => output.name.toLowerCase().includes(term) || output.channel.toLowerCase().includes(term)}
      item={(output) => (
        <Show when={!isFlashEntry(output)}>
          <ListItem
            msIcon="cast"
            href={`/outputs/${encodeURIComponent(output.name)}`}
          >
            <ListItemTitle>{output.name}</ListItemTitle>
            <ListItemDescription>{output.channel}</ListItemDescription>
            <ListItemSub><FlashBadge output={output.name} /></ListItemSub>
          </ListItem>
        </Show>
      )}
    >
      {props.children}
    </ResourceListLayout>
  );
}
