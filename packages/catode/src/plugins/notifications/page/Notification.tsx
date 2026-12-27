import { Show } from 'solid-js';
import type {
  Notification as NotificationType,
  NotificationSeverity,
} from '@catode/catode/wire';

const GLYPHS: Record<NotificationSeverity, string> = {
  info: 'ⓘ',
  success: '✓',
  warning: '⚠',
  error: '✖',
};

type Props = {
  notification: NotificationType;
};

export function Notification(props: Props) {
  const severity = () => props.notification.severity ?? 'info';

  return (
    <div classList={{
      notification: true,
      fullscreen: props.notification.fullscreen === true,
      [severity()]: true,
    }}
    >
      <div class="wrapper">
        <div class="icon">
          {GLYPHS[severity()]}
        </div>
        <div class="content">
          <Show when={props.notification.title}>
            <div class="title">
              {props.notification.title}
            </div>
          </Show>
          <Show when={props.notification.body}>
            <div>
              {props.notification.body}
            </div>
          </Show>
        </div>
        <Show when={props.notification.image}>
          <div class="image">
            <img src={props.notification.image} />
          </div>
        </Show>
      </div>
    </div>
  );
}
