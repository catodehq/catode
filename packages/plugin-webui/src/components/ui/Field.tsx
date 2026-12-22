import type { JSX } from 'solid-js';
import {
  Show,
  splitProps,
} from 'solid-js';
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

const Input = twc(
  'input',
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

    disabled:bg-ctp-surface0/40
    disabled:text-ctp-text/40
  `,
);

export type FieldProps = { label?: string } & Omit<JSX.InputHTMLAttributes<HTMLInputElement>, 'class'>;

export function Field(props: FieldProps): JSX.Element {
  const [
    local,
    rest,
  ] = splitProps(
    props,
    ['label'],
  );
  return (
    <Wrapper>
      <Show when={local.label}>
        <span>{local.label}</span>
      </Show>
      <Input {...rest} />
    </Wrapper>
  );
}
