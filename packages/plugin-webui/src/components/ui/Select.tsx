import {
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { FieldFrame } from '@/components/ui/FieldFrame';
import type { FieldFrameProps } from '@/components/ui/FieldFrame';
import { groupItems } from '@/lib/groupItems';
import { twc } from '@/styles/twc';

const Native = twc(
  'select',
  `
    h-10
    px-3
    rounded-md
    bg-raised
    text-sm
    text-fg
    focus:outline-2
    focus:outline-accent
    aria-invalid:outline-2
    aria-invalid:outline-danger
    aria-invalid:focus:outline-danger
  `,
);

export type SelectOption = {
  value: string;
  label?: string;
  group?: string | undefined;
};

function Options(props: {
  options: SelectOption[];
  value: string;
}): JSX.Element {
  return (
    <For each={props.options}>
      {(option) => (
        <option
          value={option.value}
          selected={option.value === props.value}
        >
          {option.label ?? option.value}
        </option>
      )}
    </For>
  );
}

export function Select(props: FieldFrameProps & {
  value: string;
  options: SelectOption[];
  placeholder?: string | undefined;
  onChange: (value: string) => void;
}): JSX.Element {
  return (
    <FieldFrame
      label={props.label}
      help={props.help}
      error={props.error}
    >
      <Native
        aria-invalid={props.error !== undefined}
        value={props.value}
        onChange={(event) => props.onChange(event.currentTarget.value)}
      >
        <Show when={props.placeholder}>
          <option value="">{props.placeholder}</option>
        </Show>
        <For each={groupItems(
          props.options,
          (option) => option.group,
        )}
        >
          {(group) => (
            <Show
              when={group.name}
              fallback={(
                <Options
                  options={group.items}
                  value={props.value}
                />
              )}
            >
              <optgroup label={group.name}>
                <Options
                  options={group.items}
                  value={props.value}
                />
              </optgroup>
            </Show>
          )}
        </For>
      </Native>
    </FieldFrame>
  );
}
