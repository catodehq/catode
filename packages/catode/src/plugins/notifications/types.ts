import type { z } from '@/core/zod';
import type { notificationSchema } from './notificationsPlugin';

export type Notification = z.infer<typeof notificationSchema>;

export type NotificationSeverity = NonNullable<Notification['severity']>;

export type NotificationsState = Record<string, Notification>;

export type NotificationInput = {
  id?: string;
  title?: string;
  body?: string;
  severity?: NotificationSeverity;
  image?: string;
  fullscreen?: boolean;
  emergency?: boolean;
  duration?: string;
  until?: string;
};

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'notifications:shown': { notification: Notification };
    'notifications:cancelled': { id: string };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'notifications:show': {
      args: NotificationInput;
      result: { id: string };
    };
    'notifications:cancel': { args: { id: string } };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface RendererStateMap {
    notifications: NotificationsState;
  }
}
