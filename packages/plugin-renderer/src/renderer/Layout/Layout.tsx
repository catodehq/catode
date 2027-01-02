import {
  createMemo,
  For,
} from 'solid-js';
import { styled } from 'solid-styled-components';
import { createElementOrder } from '@/renderer/elementOrder';
import { PlacementScope } from '@/renderer/PlacementScope';
import { state } from '@/renderer/store';
import {
  layoutOrder,
  zLayout,
} from '@/renderer/styles';
import { Area } from './Area';

const Container = styled.div<{ $rank: number }>`
  position: fixed;
  inset: 0;
  pointer-events: none;
  ${({ $rank }) => zLayout($rank)}
`;

type Props = {
  name: string;
  rank: number;
};

export function Layout(props: Props) {
  const names = (): string[] => Object.keys(state.layouts[props.name]?.areas ?? {});
  const areaNames = createElementOrder(names);
  const ranks = createMemo(() => Object.fromEntries(names().sort().map((
    area,
    index,
  ) => [
    area,
    index,
  ])));

  return (
    <Container $rank={props.rank}>
      <PlacementScope order={layoutOrder(props.rank)}>
        <For each={areaNames()}>
          {(area) => (
            <Area
              layout={props.name}
              area={area}
              rank={ranks()[area] ?? 0}
            />
          )}
        </For>
      </PlacementScope>
    </Container>
  );
}
