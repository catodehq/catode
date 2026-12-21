import {
  createSignal,
  onCleanup,
  onMount,
} from 'solid-js';
import type { ParentProps } from 'solid-js';
import { styled } from 'solid-styled-components';
import {
  centeredStyle,
  disabledStyle,
  fullsizeStyle,
} from '@/renderer/styles';
import { zMainScreen } from '@/renderer/styles/zIndex';

const Container = styled.div<{
  $isActive: boolean;
  $fontSize: string;
}>`
  ${fullsizeStyle()}
  ${centeredStyle()}
  ${disabledStyle()}
  ${zMainScreen(2)}
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.3s ease-in;

  font-size: ${({ $fontSize }) => $fontSize};

  ${({ $isActive }) => $isActive
    ? `
    opacity: 1;
  `
    : ''}
`;

type Props = {
  isActive: boolean;
  class?: string;
} & ParentProps;

export function ScreenOverlay(props: Props) {
  let containerRef!: HTMLDivElement;
  const [
    fontSize,
    setFontSize,
  ] = createSignal('32px');

  const updateSize = () => {
    if (!containerRef) {
      return;
    };

    const w = containerRef.clientWidth;
    const h = containerRef.clientHeight;

    const baseSize = Math.min(
      w * 0.0425,
      h * 0.065,
    );
    const finalSize = Math.max(
      baseSize,
      1,
    );

    setFontSize(`${finalSize}px`);
  };

  onMount(() => {
    updateSize();

    const resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(containerRef);

    window.addEventListener(
      'resize',
      updateSize,
    );

    onCleanup(() => {
      resizeObserver.disconnect();
      window.removeEventListener(
        'resize',
        updateSize,
      );
    });
  });

  return (
    <Container
      ref={containerRef}
      $fontSize={fontSize()}
      $isActive={props.isActive}
      class={props.class}
    >
      {props.children}
    </Container>
  );
}
