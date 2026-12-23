import {
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { twc } from '@/styles/twc';

const Track = twc(
  'div',
  `
    flex
    gap-1
    p-1
    rounded-md
    bg-ground
  `,
);

const Option = twc(
  'button',
  `
    flex
    flex-1
    items-center
    justify-center
    gap-2
    h-8
    rounded
    text-sm
    font-medium
    text-fg-muted
    cursor-pointer
    transition-colors
    hover:text-fg
    aria-pressed:bg-raised
    aria-pressed:text-fg
    aria-pressed:font-semibold
    focus-visible:outline-2
    focus-visible:outline-accent
  `,
);

type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  msIcon?: string;
};

type Props<T extends string> = {
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
};

export function Segmented<T extends string>(props: Props<T>): JSX.Element {
  return (
    <Track
      role="group"
      aria-label={props.label}
    >
      <For each={props.options}>
        {(option) => (
          <Option
            type="button"
            aria-pressed={props.value === option.value}
            onClick={() => props.onChange(option.value)}
          >
            <Show when={option.msIcon}>
              {(symbol) => (
                <MaterialSymbol
                  size={16}
                  symbol={symbol()}
                />
              )}
            </Show>
            {option.label}
          </Option>
        )}
      </For>
    </Track>
  );
}
