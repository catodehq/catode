import { twc } from '@/styles/twc';

export const DetailBody = twc(
  'div',
  `
    flex-1
    @container
    min-h-0
    p-(--detail-pad)
    [--detail-pad:--spacing(4)]
    md:[--detail-pad:--spacing(6)]
    overflow-y-auto
  `,
);
