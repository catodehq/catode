import {
  createMemo,
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import {
  layouts,
  screenshots,
} from '@/api/resources';
import type {
  Area,
  Layout,
  ScreenshotEntry,
} from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import {
  Row,
  SectionTitle,
  Stack,
} from '@/components/ui/flow';
import { Muted } from '@/components/ui/text';
import { createActionRunner } from '@/lib/createActionRunner';
import { createLiveQuery } from '@/lib/createLiveQuery';
import { createLiveResource } from '@/lib/createLiveResource';
import { createScreenshotImage } from '@/lib/createScreenshotImage';
import { formatRelative } from '@/lib/format';
import { twc } from '@/styles/twc';

const CROP_MAX_HEIGHT_REM = 14;

const Placement = twc(
  'figure',
  `
    flex
    flex-col
    gap-1.5
    m-0
  `,
);

const Crop = twc(
  'div',
  `
    relative
    overflow-hidden
    rounded-lg
    bg-sunken
  `,
);

const CropImage = twc(
  'img',
  `
    absolute
    max-w-none
  `,
);

const PlacementCaption = twc(
  'figcaption',
  `
    font-mono
    text-xs
    text-fg-muted
  `,
);

type Placed = {
  layout: string;
  name: string;
  area: Area;
};

type Props = {
  output: string;
};

function placementsOf(
  list: Layout[],
  output: string,
): Placed[] {
  return list.flatMap((layout) => Object.entries(layout.areas)
    .filter(([
      , area,
    ]) => area.output === output)
    .map(([
      name,
      area,
    ]) => ({
      layout: layout.name,
      name,
      area,
    })));
}

function newest(list: ScreenshotEntry[]): ScreenshotEntry | undefined {
  return [...list]
    .sort((
      a,
      b,
    ) => b.takenAt.localeCompare(a.takenAt))[0];
}

function cropFrame(
  shot: ScreenshotEntry,
  area: Area,
): JSX.CSSProperties {
  const ratio = (shot.width * area.width) / (shot.height * area.height);
  return {
    'aspect-ratio': ratio.toString(),
    'max-width': `${(CROP_MAX_HEIGHT_REM * ratio).toString()}rem`,
  };
}

function cropImage(area: Area): JSX.CSSProperties {
  return {
    width: `${(10_000 / area.width).toString()}%`,
    height: `${(10_000 / area.height).toString()}%`,
    left: `${((-100 * area.x) / area.width).toString()}%`,
    top: `${((-100 * area.y) / area.height).toString()}%`,
  };
}

export function OnScreen(props: Props): JSX.Element {
  const layoutList = createLiveResource(
    layouts.list,
    ['layouts'],
  );
  const shots = createLiveQuery('screenshots:latest-per-renderer');
  const actions = createActionRunner();

  const visible = createMemo(() => placementsOf(
    (layoutList() ?? []).filter((layout) => layout.visible),
    props.output,
  ));
  const hidden = createMemo(() => [
    ...new Set(placementsOf(
      (layoutList() ?? []).filter((layout) => !layout.visible),
      props.output,
    ).map((placed) => placed.layout)),
  ]);
  const shot = createMemo(() => newest(shots() ?? []));
  const image = createScreenshotImage(shot);

  // Fire-and-forget on the server: the new entry arrives via the change stream.
  const capture = actions.run(
    'capture',
    () => screenshots.capture(),
  );

  const absent = (): string => (hidden().length > 0
    ? `Not on screen. ${props.output} is placed in ${hidden().join(', ')}, which ${hidden().length === 1 ? 'is' : 'are'} hidden.`
    : `Not on screen. No layout has an area showing ${props.output}.`);

  return (
    <Show when={layoutList()}>
      <Card>
        <Stack>
          <Row>
            <SectionTitle>On screen</SectionTitle>
            <Show when={visible().length > 0}>
              <Button
                renderAs="button"
                layout="ghost"
                size="sm"
                label="Capture"
                msIcon="photo_camera"
                status={actions.status('capture')}
                onClick={() => void capture()}
              />
            </Show>
          </Row>
          <Show when={actions.error()}>
            <Card tone="danger">{actions.error()}</Card>
          </Show>
          <Show
            when={visible().length > 0}
            fallback={<Muted>{absent()}</Muted>}
          >
            <For each={visible()}>
              {(placed) => (
                <Placement>
                  <Show when={shot()}>
                    {(current) => (
                      <Crop style={cropFrame(
                        current(),
                        placed.area,
                      )}
                      >
                        <Show when={image()}>
                          {(src) => (
                            <CropImage
                              src={src()}
                              alt={`Area ${placed.name} of layout ${placed.layout}`}
                              style={cropImage(placed.area)}
                            />
                          )}
                        </Show>
                      </Crop>
                    )}
                  </Show>
                  <PlacementCaption>{`${placed.layout} / ${placed.name}`}</PlacementCaption>
                </Placement>
              )}
            </For>
            <Muted>
              {shot() === undefined
                ? 'No screenshot yet. Capture one to see it.'
                : `Captured ${formatRelative(shot()?.takenAt ?? '')} on ${shot()?.renderer ?? ''}. Shows whatever was painted there, anything on top included.`}
            </Muted>
          </Show>
        </Stack>
      </Card>
    </Show>
  );
}
