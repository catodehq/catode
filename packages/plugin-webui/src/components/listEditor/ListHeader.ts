import { twc } from '@/styles/twc';

export const ListHeader = twc(
  'div',
  `
    flex
    h-14
    shrink-0
    items-center
    justify-between
    gap-2
    border-b
    border-ctp-mantle
    px-4
    shadow-lg
  `,
);
