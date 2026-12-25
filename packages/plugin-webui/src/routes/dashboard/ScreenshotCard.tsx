import {
  createMemo,
  createSignal,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { screenshots } from '@/api/resources';
import type { ScreenshotEntry } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { Select } from '@/components/ui/Select';
import { createActionRunner } from '@/lib/createActionRunner';
import { createScreenshotImage } from '@/lib/createScreenshotImage';
import {
  formatBytes,
  formatRelative,
} from '@/lib/format';
import {
  Panel,
  PanelActions,
  PanelBody,
  PanelHeader,
  PanelTitle,
  Shot,
  ShotCaption,
  ShotEmpty,
  ShotImage,
} from '@/routes/dashboard/parts';

type Props = {
  latestPerRenderer: ScreenshotEntry[] | undefined;
};

export function ScreenshotCard(props: Props): JSX.Element {
  const actions = createActionRunner();
  const [
    renderer,
    setRenderer,
  ] = createSignal<string | null>(null);

  const renderers = createMemo(() => (props.latestPerRenderer ?? []).map((shot) => shot.renderer).sort());
  const selected = () => renderer() ?? renderers()[0] ?? 'main';
  const latest = createMemo(() => (props.latestPerRenderer ?? []).find((shot) => shot.renderer === selected()));

  const image = createScreenshotImage(latest);

  // Fire-and-forget on the server: the new entry arrives via the change stream.
  const capture = actions.run(
    'capture',
    () => screenshots.capture(),
  );

  return (
    <Panel span="two">
      <PanelHeader>
        <PanelTitle>
          <MaterialSymbol
            size={16}
            symbol="photo_camera"
          />
          On screen
        </PanelTitle>
        <PanelActions>
          <Show when={renderers().length > 1}>
            <Select
              value={selected()}
              options={renderers().map((name) => ({ value: name }))}
              onChange={setRenderer}
            />
          </Show>
          <Button
            renderAs="button"
            layout="primary"
            size="md"
            label="Capture"
            msIcon="photo_camera"
            status={actions.status('capture')}
            onClick={() => void capture()}
          />
        </PanelActions>
      </PanelHeader>
      <PanelBody>
        <Show when={actions.error()}>
          <Card tone="danger">{actions.error()}</Card>
        </Show>
        <Shot>
          <Show
            when={latest()}
            fallback={<ShotEmpty>No screenshot yet. Capture one to see what the renderer is showing.</ShotEmpty>}
          >
            {(entry) => (
              <>
                <Show when={image()}>
                  {(src) => (
                    <ShotImage
                      src={src()}
                      alt={`Renderer ${entry().renderer}`}
                    />
                  )}
                </Show>
                <ShotCaption>
                  <span>{`${entry().renderer} · ${formatRelative(entry().takenAt)}`}</span>
                  <span>{`${entry().width.toString()}×${entry().height.toString()} · ${formatBytes(entry().bytes)}`}</span>
                </ShotCaption>
              </>
            )}
          </Show>
        </Shot>
      </PanelBody>
    </Panel>
  );
}
