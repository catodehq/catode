import type {
  ComponentProps,
  JSX,
} from 'solid-js';
import { twc } from '@/styles/twc';

export const Stack = twc(
  'div',
  'flex flex-col gap-4',
);

export const Row = twc(
  'div',
  'flex items-center justify-between gap-4',
);

const StyledForm = twc(
  'form',
  'flex flex-col gap-4',
);

// The browser's own validation bubbles are off: the API validates, and its answer is shown at the field.
export function Form(props: ComponentProps<typeof StyledForm>): JSX.Element {
  return (
    <StyledForm
      noValidate
      {...props}
    />
  );
}

export const Actions = twc(
  'div',
  `
    flex
    flex-wrap
    items-center
    gap-2
  `,
);

export const Fields = twc(
  'div',
  `
    grid
    grid-cols-1
    @md:grid-cols-2
    gap-4
  `,
);

export const SectionTitle = twc(
  'h3',
  `
    text-sm
    font-semibold
    text-fg
  `,
);
