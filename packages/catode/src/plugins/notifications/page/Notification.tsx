import { Show } from 'solid-js';
import type {
  Notification as NotificationType,
  NotificationSeverity,
} from '@catode/catode/wire';

const MARKS: Record<NotificationSeverity, string> = {
  info: 'M12 11v6M12 7h.01',
  success: 'M6.5 12.5l3.5 3.5 7.5-8',
  warning: 'M12 7v6M12 17h.01',
  error: 'M8 8l8 8M16 8l-8 8',
};

type Props = {
  notification: NotificationType;
};

/** One notification: a card in the stack, or the whole display when it is `fullscreen`. */
export function Notification(props: Props) {
  const severity = () => props.notification.severity ?? 'info';

  return (
    <div classList={{
      toast: props.notification.fullscreen !== true,
      cover: props.notification.fullscreen === true,
      [severity()]: true,
    }}
    >
      <div class="badge">
        <svg viewBox="0 0 24 24">
          <path d={MARKS[severity()]} />
        </svg>
      </div>
      <div class="text">
        <Show when={props.notification.title}>
          <div class="title">
            {props.notification.title}
          </div>
        </Show>
        <Show when={props.notification.body}>
          <div class="body">
            {props.notification.body}
          </div>
        </Show>
      </div>
      <Show when={props.notification.image}>
        <img
          class="image"
          src={props.notification.image}
        />
      </Show>
    </div>
  );
}
