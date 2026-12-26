import {
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { FieldFrame } from '@/components/ui/FieldFrame';
import type { FieldFrameProps } from '@/components/ui/FieldFrame';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { groupItems } from '@/lib/groupItems';
import { twc } from '@/styles/twc';

const Control = twc(
  'div',
  `
    relative
  `,
);

const Chevron = twc(
  'span',
  `
    absolute
    top-1/2
    right-2.5
    flex
    -translate-y-1/2
    text-fg-muted
    pointer-events-none
  `,
);

const Native = twc(
  'select',
  `
    w-full
    h-10
    pr-9
    pl-3
    appearance-none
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
  label?: string | undefined;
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
      <Control>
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
        <Chevron>
          <MaterialSymbol
            size={16}
            symbol="expand_more"
          />
        </Chevron>
      </Control>
    </FieldFrame>
  );
}
