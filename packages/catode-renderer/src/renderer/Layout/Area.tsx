import {
  createMemo,
  Show,
} from 'solid-js';
import { styled } from 'solid-styled-components';
import { Screen } from '@/renderer/Screen';
import { state } from '@/renderer/store';
import {
  areaStyle,
  fullsizeStyle,
  zFlashScreen,
} from '@/renderer/styles';

const FLASH_PREFIX = 'flash:';

const Container = styled.div<{
  $x: number;
  $y: number;
  $width: number;
  $height: number;
}>`
  ${({
    $x,
    $y,
    $width,
    $height,
  }) => areaStyle(
    $x,
    $y,
    $width,
    $height,
  )}
  isolation: isolate;
  overflow: hidden;
  pointer-events: auto;
`;

const FlashLayer = styled.div`
  ${fullsizeStyle()}
  ${zFlashScreen(0)}
`;

type Props = {
  layout: string;
  area: string;
};

export function Area(props: Props) {
  const area = createMemo(() => state.layouts[props.layout]?.areas[props.area]);
  const flashScreen = createMemo(() => {
    const screen = area()?.screen;
    return screen === undefined ? undefined : `${FLASH_PREFIX}${screen}`;
  });
  const hasFlash = createMemo(() => {
    const name = flashScreen();
    return name !== undefined && state.screens[name] !== undefined;
  });

  return (
    <Show when={area()}>
      {(activeArea) => (
        <Container
          $x={activeArea().x}
          $y={activeArea().y}
          $width={activeArea().width}
          $height={activeArea().height}
        >
          <Screen
            screen={activeArea().screen}
            idleName={props.area}
          />
          <Show when={hasFlash() ? flashScreen() : undefined}>
            {(flash) => (
              <FlashLayer>
                <Screen
                  screen={flash()}
                  idleName={props.area}
                  flash
                />
              </FlashLayer>
            )}
          </Show>
        </Container>
      )}
    </Show>
  );
}
