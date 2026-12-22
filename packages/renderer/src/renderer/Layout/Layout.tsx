import {
  createMemo,
  For,
} from 'solid-js';
import { styled } from 'solid-styled-components';
import { state } from '@/renderer/store';
import { zMainScreen } from '@/renderer/styles';
import { Area } from './Area';

const Container = styled.div<{ $rank: number }>`
  position: fixed;
  inset: 0;
  pointer-events: none;
  ${({ $rank }) => zMainScreen($rank)}
`;

type Props = {
  name: string;
  rank: number;
};

export function Layout(props: Props) {
  const areaNames = createMemo(() => Object.keys(state.layouts[props.name]?.areas ?? {}).sort());

  return (
    <Container $rank={props.rank}>
      <For each={areaNames()}>
        {(area) => (
          <Area
            layout={props.name}
            area={area}
          />
        )}
      </For>
    </Container>
  );
}
