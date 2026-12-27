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

/** One of the two stacks: which one, the layer says in its env. */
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
      env,
      state,
    } = event.data;
    setShown(
      'notifications',
      reconcile(
        stackNotifications(
          state.notifications ?? {},
          {
            emergency: env.emergency === true,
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

  return (
    <div class="stack">
      <For each={shown.notifications}>
        {(notification) => <Notification notification={notification} />}
      </For>
    </div>
  );
}
