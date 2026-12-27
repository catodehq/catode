import {
  createMemo,
  Show,
} from 'solid-js';
import { styled } from 'solid-styled-components';
import { Output } from '@/renderer/Output';
import { state } from '@/renderer/store';
import {
  areaStyle,
  fullsizeStyle,
  zFlash,
} from '@/renderer/styles';

const FLASH_PREFIX = 'flash:';

const Container = styled.div<{
  $x: number;
  $y: number;
  $width: number;
  $height: number;
  $rank: number;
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
  z-index: ${({ $rank }) => $rank};
  isolation: isolate;
  overflow: hidden;
  pointer-events: auto;
`;

const FlashLayer = styled.div`
  ${fullsizeStyle()}
  ${zFlash(0)}
`;

type Props = {
  layout: string;
  area: string;
  rank: number;
};

export function Area(props: Props) {
  const area = createMemo(() => state.layouts[props.layout]?.areas[props.area]);
  const flashOutput = createMemo(() => {
    const output = area()?.output;
    return output === undefined ? undefined : `${FLASH_PREFIX}${output}`;
  });
  const hasFlash = createMemo(() => {
    const name = flashOutput();
    return name !== undefined && state.outputs[name] !== undefined;
  });

  return (
    <Show when={area()}>
      {(activeArea) => (
        <Container
          $x={activeArea().x}
          $y={activeArea().y}
          $width={activeArea().width}
          $height={activeArea().height}
          $rank={props.rank}
        >
          <Output
            output={activeArea().output}
            idleName={props.area}
          />
          <Show when={hasFlash() ? flashOutput() : undefined}>
            {(flash) => (
              <FlashLayer>
                <Output
                  output={flash()}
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
