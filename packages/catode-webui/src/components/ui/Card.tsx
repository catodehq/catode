import { twc } from '@/styles/twc';

export const Card = twc(
  'div',
  `
    p-4
    rounded-lg
    border
    border-ctp-surface0/70
    bg-ctp-surface0/50
  `,
  {
    variants: {
      tone: {
        default: '',
        danger: `
          border-red-900
          bg-red-950/40
          text-red-300
        `,
      },
    },
    defaultVariants: { tone: 'default' },
  },
);
