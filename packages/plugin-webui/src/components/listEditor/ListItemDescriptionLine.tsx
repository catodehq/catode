import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { ListItemDescription } from './ListItemDescription';

export function ListItemDescriptionLine(props: { text: string | undefined }): JSX.Element {
  return (
    <ListItemDescription>
      <Show
        when={props.text}
        fallback={<i>No description</i>}
      >
        {props.text}
      </Show>
    </ListItemDescription>
  );
}
