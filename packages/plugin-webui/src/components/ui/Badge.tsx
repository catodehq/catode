import { twc } from '@/styles/twc';

export const Badge = twc(
  'span',
  `
    inline-flex
    items-center
    self-start
    rounded-full
    px-2
    py-0.5
    text-xs
    font-medium
    whitespace-nowrap
  `,
  {
    variants: {
      tone: {
        on: `
          bg-ok/15
          text-ok
        `,
        off: `
          bg-raised
          text-fg-muted
        `,
        accent: `
          bg-warn/15
          text-warn
        `,
        danger: `
          bg-danger/15
          text-danger
        `,
      },
    },
    defaultVariants: { tone: 'off' },
  },
);
