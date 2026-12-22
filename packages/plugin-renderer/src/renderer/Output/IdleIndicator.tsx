import { Show } from 'solid-js';
import { styled } from 'solid-styled-components';
import { TextBlock } from '@/renderer/components/TextBlock';
import {
  blueColor,
  whiteColor,
} from '@/renderer/styles/color';
import {
  largeBoldTypography,
  mediumBoldTypography,
} from '@/renderer/styles/typography';
import { OutputOverlay } from './OutputOverlay';

const Container = styled(OutputOverlay)`
  background-color: ${blueColor};
  color: ${whiteColor};
`;

const Content = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
`;

const IdleName = styled(TextBlock)`
  ${largeBoldTypography()}
  color: ${whiteColor};
  white-space: nowrap;
`;

const IdleMessage = styled(TextBlock)`
  ${mediumBoldTypography()}
  color: ${whiteColor};
  white-space: nowrap;
`;

type Props = {
  name: string;
  output: string;
};

export function IdleOverlay(props: Props) {
  return (
    <Container isActive>
      <Content>
        <IdleName>{props.name}</IdleName>
        <Show when={props.output !== props.name}>
          <IdleMessage>
            Output:
            {' '}
            {props.output}
          </IdleMessage>
        </Show>
        <IdleMessage>No channel selected</IdleMessage>
      </Content>
    </Container>
  );
}
