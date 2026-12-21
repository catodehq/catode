import { twc } from '@/styles/twc';

export const DetailHeader = twc(
  'div',
  `
    flex
    items-center
    justify-between
    shrink-0
    gap-2
    h-14
    px-6
    border-b
    border-ctp-crust
    bg-ctp-mantle
    shadow-lg
  `,
);
