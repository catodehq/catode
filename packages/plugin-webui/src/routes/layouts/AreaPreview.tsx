import { For } from 'solid-js';
import type { JSX } from 'solid-js';
import { twc } from '@/styles/twc';

const Frame = twc(
  'div',
  `
    relative
    w-full
    aspect-video
    overflow-hidden
    rounded-lg
    bg-sunken
  `,
);

const Box = twc(
  'button',
  `
    absolute
    flex
    flex-wrap
    content-center
    items-baseline
    justify-center
    gap-x-2
    overflow-hidden
    rounded-md
    border-2
    border-sunken
    bg-raised
    text-xs
    text-fg-muted
    cursor-pointer
  `,
  {
    variants: {
      isSelected: {
        true: `
          bg-accent/15
          text-accent
          outline-2
          -outline-offset-4
          outline-accent
        `,
      },
    },
  },
);

const AreaName = twc(
  'span',
  `
    font-semibold
  `,
);

const AreaOutput = twc(
  'span',
  `
    font-mono
  `,
);

export type PreviewArea = {
  key: string;
  output: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export function AreaPreview(props: {
  areas: PreviewArea[];
  selected: number | null;
  onSelect: (index: number) => void;
}): JSX.Element {
  return (
    <Frame>
      <For each={props.areas}>
        {(
          area,
          index,
        ) => (
          <Box
            type="button"
            isSelected={props.selected === index()}
            style={{
              left: `${area.x.toString()}%`,
              top: `${area.y.toString()}%`,
              width: `${area.width.toString()}%`,
              height: `${area.height.toString()}%`,
            }}
            onClick={() => props.onSelect(index())}
          >
            <AreaName>{area.key}</AreaName>
            <AreaOutput>{area.output}</AreaOutput>
          </Box>
        )}
      </For>
    </Frame>
  );
}
