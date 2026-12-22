import { styled } from 'solid-styled-components';
import { TextBlock } from '@/renderer/components/TextBlock';
import { OutputOverlay } from '@/renderer/Output/OutputOverlay';
import {
  blueColor,
  whiteColor,
} from '@/renderer/styles/color';
import { largeBoldTypography } from '@/renderer/styles/typography';

const Container = styled(OutputOverlay)`
  background-color: ${blueColor};
  color: ${whiteColor};
`;

const Message = styled(TextBlock)`
  ${largeBoldTypography()}
  white-space: nowrap;
`;

export function NoLayouts() {
  return (
    <Container isActive>
      <Message>No visible layouts</Message>
    </Container>
  );
}
