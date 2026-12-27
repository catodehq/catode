import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { ListItemDescription } from './ListItemDescription';

type Props = {
  text: string | undefined;
  /** What is missing when there is no text, as in "No description". */
  label?: string;
};

export function ListItemDescriptionLine(props: Props): JSX.Element {
  return (
    <ListItemDescription>
      <Show
        when={props.text}
        fallback={<i>{`No ${props.label ?? 'description'}`}</i>}
      >
        {props.text}
      </Show>
    </ListItemDescription>
  );
}
