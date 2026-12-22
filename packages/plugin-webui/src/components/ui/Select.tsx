import {
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { twc } from '@/styles/twc';

const Wrapper = twc(
  'label',
  `
    flex
    flex-col
    gap-1.5
    text-sm
    text-ctp-text
  `,
);

const Native = twc(
  'select',
  `
    h-10
    px-3
    rounded-md
    border
    border-ctp-surface2
    bg-ctp-surface0
    text-sm
    text-slate-200
    focus:outline-2
    focus:outline-ctp-sapphire
  `,
);

export type SelectOption = {
  value: string;
  label?: string;
};

export function Select(props: {
  label?: string;
  value: string;
  options: SelectOption[];
  placeholder?: string | undefined;
  onChange: (value: string) => void;
}): JSX.Element {
  return (
    <Wrapper>
      <Show when={props.label}>
        <span>{props.label}</span>
      </Show>
      <Native
        value={props.value}
        onChange={(event) => props.onChange(event.currentTarget.value)}
      >
        <Show when={props.placeholder}>
          <option value="">{props.placeholder}</option>
        </Show>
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
      </Native>
    </Wrapper>
  );
}
