import { styled } from 'solid-styled-components';
import { TextBlock } from '@/renderer/components/TextBlock';
import {
  redColor,
  whiteColor,
} from '@/renderer/styles/color';
import {
  largeBoldTypography,
  mediumBoldMonoTypography,
  mediumBoldTypography,
} from '@/renderer/styles/typography';
import { OutputOverlay } from './OutputOverlay';

const Container = styled(OutputOverlay)`
  background-color: ${redColor};
  color: ${whiteColor};
`;

const Content = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5em;
`;

const Title = styled(TextBlock)`
  ${largeBoldTypography()}
`;

const ErrorCode = styled(TextBlock)`
  ${mediumBoldMonoTypography()}
`;

const ErrorMessage = styled(TextBlock)`
  ${mediumBoldTypography()}
`;

type Props = {
  isActive: boolean;
  code: string;
  description: string;
  message: string;
};

export function ErrorIndicator(props: Props) {
  return (
    <Container isActive={props.isActive}>
      <Content>
        <Title>
          Error
        </Title>
        <ErrorCode>
          {props.description}
          {' '}
          {props.code}
        </ErrorCode>
        <ErrorMessage>
          {props.message}
        </ErrorMessage>
      </Content>
    </Container>
  );
}
