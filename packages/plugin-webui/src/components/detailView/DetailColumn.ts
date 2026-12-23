import { twc } from '@/styles/twc';

export const DetailColumn = twc(
  'div',
  `
    flex-col
    flex-1
    min-w-0
  `,
  {
    variants: {
      isHiddenWhenNarrow: {
        true: `
          hidden
          @3xl/panes:flex
        `,
        false: `
          flex
        `,
      },
    },
  },
);
