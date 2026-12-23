import { twc } from '@/styles/twc';

export const Card = twc(
  'div',
  `
    p-4
    rounded-xl
  `,
  {
    variants: {
      tone: {
        default: `
          bg-surface
        `,
        danger: `
          bg-danger/10
          text-danger
        `,
        warn: `
          bg-warn/10
          text-fg
        `,
      },
    },
    defaultVariants: { tone: 'default' },
  },
);
