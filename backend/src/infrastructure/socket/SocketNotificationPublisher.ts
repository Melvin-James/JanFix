import type { Notification } from "../../domain/entities/Notification.ts";
import type { INotificationRealtimePublisher } from "../../domain/interface/INotificationRealtimePublisher.ts";
import { NotificationAppMapper } from "../../application/mappers/NotificationAppMapper.ts";
import logger from "../../shared/utils/logger.ts";
import { getSocketIO } from "./socketServer.ts";
import {
    NOTIFICATION_SOCKET_EVENTS,
    getUserNotificationRoom,
} from "./socketConstants.ts";

export class SocketNotificationPublisher implements INotificationRealtimePublisher {
    publish(notification: Notification): void {
        if (!notification.id || !notification.recipientId) {
            return;
        }

        const io = getSocketIO();
        if (!io) {
            return;
        }

        try {
            const payload = NotificationAppMapper.toResponseDTO(notification);
            const room = getUserNotificationRoom(notification.recipientId);
            io.to(room).emit(NOTIFICATION_SOCKET_EVENTS.NEW, payload);
        } catch (err: unknown) {
            logger.warn(
                {
                    notificationId: notification.id,
                    recipientId: notification.recipientId,
                    err: err instanceof Error ? err.message : String(err),
                },
                "Failed to emit real-time notification event"
            );
        }
    }

    publishMany(notifications: Notification[]): void {
        if (!notifications.length) {
            return;
        }

        for (const notification of notifications) {
            this.publish(notification);
        }
    }
}
