import type {
  Notification,
  NotificationsState,
} from '@catode/catode/wire';

/**
 * The notifications one of the two stacks shows, oldest first. Unlocked, the stack
 * above the layouts shows all of them and the emergency stack none. Locked, the
 * emergency stack, which is drawn above the lock screen, shows the emergency ones
 * and the other stack the rest, which the lock screen covers.
 */
export function stackNotifications(
  notifications: NotificationsState,
  {
    emergency,
    locked,
  }: {
    emergency: boolean;
    locked: boolean;
  },
): Notification[] {
  const all = Object.values(notifications);
  if (!locked) {
    return emergency ? [] : all;
  }
  return all.filter((notification) => (notification.emergency === true) === emergency);
}
