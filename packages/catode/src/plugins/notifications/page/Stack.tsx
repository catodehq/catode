import {
  For,
  onCleanup,
  onMount,
} from 'solid-js';
import {
  createStore,
  reconcile,
} from 'solid-js/store';
import type {
  LayerPageMessage,
  Notification as NotificationType,
} from '@catode/catode/wire';
import { Notification } from './Notification';
import { stackNotifications } from './stackNotifications';

/** One of the two stacks: which one, the layer says in its variables. */
export function Stack() {
  const [
    shown,
    setShown,
  ] = createStore<{ notifications: NotificationType[] }>({ notifications: [] });

  const receive = (event: MessageEvent<LayerPageMessage>) => {
    if (event.source !== window.parent) {
      return;
    }
    const {
      variables,
      state,
    } = event.data;
    setShown(
      'notifications',
      reconcile(
        stackNotifications(
          state.notifications ?? {},
          {
            emergency: variables.emergency === true,
            locked: state.lock?.locked === true,
          },
        ),
        { key: 'id' },
      ),
    );
  };

  onMount(() => {
    window.addEventListener(
      'message',
      receive,
    );
  });
  onCleanup(() => {
    window.removeEventListener(
      'message',
      receive,
    );
  });

  const covers = () => shown.notifications.filter((notification) => notification.fullscreen === true);
  const toasts = () => shown.notifications.filter((notification) => notification.fullscreen !== true);

  return (
    <>
      <div class="covers">
        <For each={covers()}>
          {(notification) => <Notification notification={notification} />}
        </For>
      </div>
      <div class="toasts">
        <For each={toasts()}>
          {(notification) => <Notification notification={notification} />}
        </For>
      </div>
    </>
  );
}
