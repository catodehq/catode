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
import { ScreenOverlay } from './ScreenOverlay';

const Container = styled(ScreenOverlay)`
  background-color: ${blueColor};
  color: ${whiteColor};
`;

const Content = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
`;

const IdleScreenName = styled(TextBlock)`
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
  screen: string;
};

export function IdleOverlay(props: Props) {
  return (
    <Container isActive>
      <Content>
        <IdleScreenName>{props.name}</IdleScreenName>
        <Show when={props.screen !== props.name}>
          <IdleMessage>
            Screen:
            {' '}
            {props.screen}
          </IdleMessage>
        </Show>
        <IdleMessage>No channel selected</IdleMessage>
      </Content>
    </Container>
  );
}
