import { useNotificationSocket } from "../hooks/useNotificationSocket";

export function NotificationSocketManager() {
  useNotificationSocket();
  return null;
}

export default NotificationSocketManager;
