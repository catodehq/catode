import { twc } from '@/styles/twc';

export const Badge = twc(
  'span',
  `
    inline-flex
    items-center
    self-start
    rounded
    px-1.5
    py-0.5
    text-xs
    font-medium
    whitespace-nowrap
  `,
  {
    variants: {
      tone: {
        on: `
          bg-ctp-green/20
          text-ctp-green
        `,
        off: `
          bg-ctp-overlay0/30
          text-ctp-subtext0
        `,
        accent: `
          bg-ctp-peach/20
          text-ctp-peach
        `,
      },
    },
    defaultVariants: { tone: 'off' },
  },
);
