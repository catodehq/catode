import { twc } from '@/styles/twc';

export const KeyValueList = twc(
  'dl',
  `
    grid
    grid-cols-[max-content_1fr]
    gap-x-6
    gap-y-2
    text-sm
  `,
);

export const Key = twc(
  'dt',
  `
    text-ctp-subtext0
  `,
);

export const Value = twc(
  'dd',
  `
    min-w-0
    m-0
    break-all
    font-mono
    text-ctp-text
  `,
);
