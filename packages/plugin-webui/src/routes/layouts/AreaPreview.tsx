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
    rounded-md
    border
    border-ctp-surface2
    bg-ctp-crust
  `,
);

const Box = twc(
  'div',
  `
    absolute
    flex
    items-center
    justify-center
    overflow-hidden
    rounded-sm
    border
    border-ctp-sapphire/70
    bg-ctp-sapphire/20
    text-xs
    text-ctp-text
  `,
);

export type PreviewArea = {
  key: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export function AreaPreview(props: { areas: PreviewArea[] }): JSX.Element {
  return (
    <Frame>
      <For each={props.areas}>
        {(area) => (
          <Box style={{
            left: `${area.x.toString()}%`,
            top: `${area.y.toString()}%`,
            width: `${area.width.toString()}%`,
            height: `${area.height.toString()}%`,
          }}
          >
            {area.key}
          </Box>
        )}
      </For>
    </Frame>
  );
}
