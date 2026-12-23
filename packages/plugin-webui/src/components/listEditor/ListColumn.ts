import { twc } from '@/styles/twc';

export const ListColumn = twc(
  'div',
  `
    flex-col
    shrink-0
    w-full
    @3xl/panes:w-80
    @3xl/panes:border-r
    border-line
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
