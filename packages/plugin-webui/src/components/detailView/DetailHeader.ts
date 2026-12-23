import { twc } from '@/styles/twc';

export const DetailHeader = twc(
  'div',
  `
    flex
    flex-wrap
    items-center
    justify-between
    shrink-0
    gap-2
    min-h-14
    px-4
    py-2
    md:px-6
    border-b
    border-line
  `,
);
