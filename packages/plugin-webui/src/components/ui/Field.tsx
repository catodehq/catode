import type { JSX } from 'solid-js';
import { splitProps } from 'solid-js';
import { FieldFrame } from '@/components/ui/FieldFrame';
import type { FieldFrameProps } from '@/components/ui/FieldFrame';
import { twc } from '@/styles/twc';

const Input = twc(
  'input',
  `
    h-10
    px-3
    rounded-md
    bg-raised
    text-sm
    text-fg
    placeholder:text-fg-faint
    focus:outline-2
    focus:outline-accent
    aria-invalid:outline-2
    aria-invalid:outline-danger
    aria-invalid:focus:outline-danger

    disabled:opacity-50
  `,
);

export type FieldProps = FieldFrameProps & Omit<JSX.InputHTMLAttributes<HTMLInputElement>, 'class'>;

export function Field(props: FieldProps): JSX.Element {
  const [
    local,
    rest,
  ] = splitProps(
    props,
    [
      'label',
      'help',
      'error',
    ],
  );
  return (
    <FieldFrame
      label={local.label}
      help={local.help}
      error={local.error}
    >
      <Input
        aria-invalid={local.error !== undefined}
        {...rest}
      />
    </FieldFrame>
  );
}
