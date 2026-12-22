import { styled } from 'solid-styled-components';
import { TextBlock } from '@/renderer/components/TextBlock';
import {
  blueColor,
  whiteColor,
} from '@/renderer/styles/color';
import {
  largeBoldTypography,
} from '@/renderer/styles/typography';
import { ScreenOverlay } from './ScreenOverlay';
import { Spinner } from './Spinner';

const Container = styled(ScreenOverlay)`
  background-color: ${blueColor};
  color: ${whiteColor};
`;

const Content = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5em;
`;

const LoadingMessage = styled(TextBlock)`
  color: ${whiteColor};
  white-space: nowrap;
  ${largeBoldTypography()}
`;

type Props = {
  isActive: boolean;
};

export function LoadingIndicator(props: Props) {
  return (
    <Container isActive={props.isActive}>
      <Content>
        {props.isActive && (
          <Spinner />
        )}
        <LoadingMessage>
          Loading
        </LoadingMessage>
      </Content>
    </Container>
  );
}
