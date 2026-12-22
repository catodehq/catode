import {
  createMemo,
  For,
} from 'solid-js';
import { styled } from 'solid-styled-components';
import { state } from '@/renderer/store';
import {
  zEmergencyNotifications,
  zNotifications,
} from '@/renderer/styles';
import { Notification } from './Notification';

const Container = styled.div<{ $emergency: boolean }>`
  position: fixed;
  display: flex;
  flex-direction: column;
  bottom: 0;
  left: 0;
  width: 100%;
  pointer-events: none;
  ${({ $emergency }) => ($emergency ? zEmergencyNotifications() : zNotifications())}
`;

type Props = {
  emergency: boolean;
};

export function Notifications(props: Props) {
  const notifications = createMemo(() => {
    const list = Object.values(state.notifications);
    if (state.lock.locked) {
      return list.filter((notification) => Boolean(notification.emergency) === props.emergency).reverse();
    }
    return props.emergency ? [] : list;
  });

  return (
    <Container $emergency={props.emergency}>
      <For each={notifications()}>
        {(notification) => (
          <Notification notification={notification} />
        )}
      </For>
    </Container>
  );
}
