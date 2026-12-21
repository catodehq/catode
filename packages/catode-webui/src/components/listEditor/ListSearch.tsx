import type { JSX } from 'solid-js';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { twc } from '@/styles/twc';

const Wrapper = twc(
  'div',
  `
    flex
    flex-1
    min-w-0
    h-9
    items-center
    gap-2
    px-3
    rounded-md
    border
    border-ctp-surface2
    bg-ctp-surface0
    text-slate-400
    focus-within:outline-2
    focus-within:outline-ctp-sapphire
  `,
);

const Input = twc(
  'input',
  `
    min-w-0
    flex-1
    bg-transparent
    text-sm
    text-slate-200
    outline-none
    placeholder:text-slate-400
  `,
);

export type ListSearchProps = {
  value: string;
  placeholder?: string;
  onInput: (value: string) => void;
};

export function ListSearch(props: ListSearchProps): JSX.Element {
  return (
    <Wrapper>
      <MaterialSymbol
        size={16}
        symbol="search"
      />
      <Input
        type="search"
        value={props.value}
        placeholder={props.placeholder ?? 'Search…'}
        onInput={(event) => props.onInput(event.currentTarget.value)}
      />
    </Wrapper>
  );
}
