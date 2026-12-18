import type { Notification } from "../entities/Notification.ts";

export interface INotificationRealtimePublisher {
    publish(notification: Notification): void;
    publishMany(notifications: Notification[]): void;
}
