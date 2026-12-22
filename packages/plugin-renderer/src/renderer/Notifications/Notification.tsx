import { Show } from 'solid-js';
import { styled } from 'solid-styled-components';
import type { Notification as NotificationType } from '@catode/catode/wire';

type Severity = NotificationType['severity'];

const backgroundFor = ($severity: Severity): string => {
  switch ($severity) {
    case 'error':
      return '#ff1744';
    case 'warning':
      return '#ffc400';
    case 'success':
      return '#00e676';
    case 'info':
    default:
      return '#0091ea';
  }
};

const colorFor = ($severity: Severity): string => {
  switch ($severity) {
    case 'warning':
    case 'success':
      return 'rgba(0, 0, 0, 0.87)';
    case 'error':
    case 'info':
    default:
      return '#fff';
  }
};

const glyphFor = (severity: Severity): string => {
  switch (severity) {
    case 'error':
      return '✖';
    case 'warning':
      return '⚠';
    case 'success':
      return '✓';
    case 'info':
    default:
      return 'ⓘ';
  }
};

const ToastContainer = styled.div<{ $severity: Severity }>`
  font-family: sans-serif;
  font-size: 6.5vh;
  margin: 0 2vh 2vh 2vh;
  padding: 4vh 0;
  background-color: ${({ $severity }) => backgroundFor($severity)};
  color: ${({ $severity }) => colorFor($severity)};
`;

const FullscreenContainer = styled.div<{ $severity: Severity }>`
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  padding: 6vh 4vh;
  display: flex;
  align-items: center;
  font-family: sans-serif;
  font-size: 6.5vh;
  background-color: ${({ $severity }) => backgroundFor($severity)};
  color: ${({ $severity }) => colorFor($severity)};
`;

const Wrapper = styled.div`
  display: flex;
`;

const IconContainer = styled.div<{ $isFullscreen: boolean }>`
  font-size: ${({ $isFullscreen }) => ($isFullscreen ? '20vh' : '15vh')};
  padding-left: 2vh;
`;

const Content = styled.div<{ $isFullscreen: boolean }>`
  flex: 1;
  padding-left: ${({ $isFullscreen }) => ($isFullscreen ? '4vh' : '2vh')};
  padding-right: ${({ $isFullscreen }) => ($isFullscreen ? '4vh' : '2vh')};
  padding-bottom: 2vh;
`;

const Title = styled.div<{ $isFullscreen: boolean }>`
  font-weight: bold;
  font-size: ${({ $isFullscreen }) => ($isFullscreen ? '7.5vh' : '1em')};
  padding-bottom: 2.5vh;
`;

const Body = styled.div`
  font-weight: normal;
`;

const ImageContainer = styled.div`
  padding-right: 2vh;
`;

const Image = styled.img`
  display: block;
  max-width: 50vh;
`;

type ContentProps = {
  notification: NotificationType;
  isFullscreen: boolean;
};

function NotificationContent(props: ContentProps) {
  return (
    <Wrapper>
      <IconContainer $isFullscreen={props.isFullscreen}>
        {glyphFor(props.notification.severity)}
      </IconContainer>
      <Content $isFullscreen={props.isFullscreen}>
        <Show when={props.notification.title}>
          <Title $isFullscreen={props.isFullscreen}>
            {props.notification.title}
          </Title>
        </Show>
        <Show when={props.notification.body}>
          <Body>
            {props.notification.body}
          </Body>
        </Show>
      </Content>
      <Show when={props.notification.image}>
        <ImageContainer>
          <Image src={props.notification.image} />
        </ImageContainer>
      </Show>
    </Wrapper>
  );
}

type Props = {
  notification: NotificationType;
};

export function Notification(props: Props) {
  return (
    <Show
      when={props.notification.fullscreen}
      fallback={(
        <ToastContainer $severity={props.notification.severity}>
          <NotificationContent
            notification={props.notification}
            isFullscreen={false}
          />
        </ToastContainer>
      )}
    >
      <FullscreenContainer $severity={props.notification.severity}>
        <NotificationContent
          notification={props.notification}
          isFullscreen
        />
      </FullscreenContainer>
    </Show>
  );
}
