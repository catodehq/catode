import type { JSX } from 'solid-js';
import { twc } from '@/styles/twc';

const Wrapper = twc(
  'label',
  `
    flex
    items-center
    gap-2
    select-none
    text-sm
    text-ctp-text
  `,
);

const Box = twc(
  'input',
  `
    h-5
    w-5
    accent-ctp-sapphire
  `,
);

export function Checkbox(props: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}): JSX.Element {
  return (
    <Wrapper>
      <Box
        type="checkbox"
        checked={props.checked}
        onChange={(e) => props.onChange(e.currentTarget.checked)}
      />
      <span>{props.label}</span>
    </Wrapper>
  );
}
