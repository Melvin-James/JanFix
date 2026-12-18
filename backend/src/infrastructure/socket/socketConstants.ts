export const NOTIFICATION_SOCKET_EVENTS = {
    NEW: "notification:new",
} as const;

export function getUserNotificationRoom(userId: string): string {
    return `user:${userId}`;
}
