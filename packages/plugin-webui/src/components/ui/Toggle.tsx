import type { JSX } from 'solid-js';
import { twc } from '@/styles/twc';

const Track = twc(
  'button',
  `
    group
    relative
    inline-flex
    h-6
    w-11
    shrink-0
    cursor-pointer
    items-center
    rounded-full
    border-2
    border-transparent
    bg-raised-hover
    transition-colors
    focus-visible:outline-2
    focus-visible:outline-accent
    aria-[checked=true]:bg-accent
    disabled:cursor-default
    disabled:opacity-50
  `,
);

const Knob = twc(
  'span',
  `
    pointer-events-none
    inline-block
    h-5
    w-5
    rounded-full
    bg-fg-muted
    group-aria-[checked=true]:bg-accent-fg
    transition-transform
    translate-x-0
    group-aria-[checked=true]:translate-x-5
  `,
);

export function Toggle(props: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}): JSX.Element {
  return (
    <Track
      type="button"
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      title={props.label}
      disabled={props.disabled ?? false}
      onClick={() => props.onChange(!props.checked)}
    >
      <Knob />
    </Track>
  );
}
