import { twc } from '@/styles/twc';

export const Stack = twc(
  'div',
  'flex flex-col gap-4',
);

export const Row = twc(
  'div',
  'flex items-center justify-between gap-4',
);

export const Form = twc(
  'form',
  'flex flex-col gap-4',
);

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
    grid-cols-2
    gap-4
  `,
);

export const SectionTitle = twc(
  'h3',
  `
    text-sm
    font-semibold
    text-ctp-subtext1
    uppercase
    tracking-wide
  `,
);
