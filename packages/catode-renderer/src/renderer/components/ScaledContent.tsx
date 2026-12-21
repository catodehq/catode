import {
  createSignal,
  onCleanup,
  onMount,
} from 'solid-js';
import type { ParentProps } from 'solid-js';
import { styled } from 'solid-styled-components';
import { fullsizeStyle } from '@/renderer/styles';

const Container = styled.div<{
  $fontSize: string;
}>`
  ${fullsizeStyle()}
  width: 100%;
  height: 100%;
  font-size: ${({ $fontSize }) => $fontSize};
`;

type Props = {
  class?: string;
} & ParentProps;

export function ScaledContent(props: Props) {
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
      w * 0.025,
      h * 0.039,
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
      class={props.class}
    >
      {props.children}
    </Container>
  );
}
