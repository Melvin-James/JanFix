import { useEffect } from "react";
import { io, type Socket } from "socket.io-client";
import axiosInstance from "../../../api/axios";
import { useAuthStore } from "../../../store/authStore";
import {
  registerNotificationCrossTabPoster,
  useNotificationStore,
} from "../store/notificationStore";
import type {
  NotificationItem,
  NotificationSocketStatus,
  NotificationSyncMessage,
} from "../types/notificationTypes";

const NOTIFICATION_EVENT_NEW = "notification:new";
const NOTIFICATION_SYNC_CHANNEL = "janfix_notifications";
const VISIBILITY_SYNC_COOLDOWN_MS = 2000;
const REFRESH_COOLDOWN_MS = 10000;

export function getNotificationSocketBaseUrl(): string {
  const apiUrl = import.meta.env.VITE_API_BASE_URL as string | undefined;
  if (!apiUrl) return "http://localhost:5000";
  try {
    const base =
      typeof window !== "undefined" ? window.location.origin : "http://localhost:5000";
    const parsed = new URL(apiUrl, base);
    return parsed.origin;
  } catch {
    return "http://localhost:5000";
  }
}

class NotificationSocketManager {
  private socket: Socket | null = null;
  private connectedUserId: string | null = null;
  private consumerCount = 0;
  private hasConnectedOnce = false;
  private isRefreshingSession = false;
  private lastRefreshAttemptAt = 0;
  private wasTabHidden = false;
  private lastVisibilitySyncAt = 0;
  private channel: BroadcastChannel | null = null;
  private readonly sourceId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `tab-${Math.random().toString(36).slice(2)}`;
  private globalListenersAttached = false;

  private handleVisibilityChange = () => {
    if (typeof document === "undefined") return;

    if (document.visibilityState === "hidden") {
      this.wasTabHidden = true;
      return;
    }

    if (document.visibilityState === "visible" && this.wasTabHidden) {
      this.wasTabHidden = false;
      if (!this.connectedUserId) return;

      const now = Date.now();
      if (now - this.lastVisibilitySyncAt >= VISIBILITY_SYNC_COOLDOWN_MS) {
        this.lastVisibilitySyncAt = now;
        void useNotificationStore.getState().fetchNotifications({ showLoading: false });
      }

      if (this.socket && !this.socket.connected) {
        this.socket.connect();
      }
    }
  };

  private handleOnline = () => {
    if (!this.connectedUserId) return;
    if (this.socket && !this.socket.connected) {
      this.socket.connect();
    }
    void useNotificationStore.getState().fetchNotifications({ showLoading: false });
  };

  private attachGlobalListeners(): void {
    if (this.globalListenersAttached) return;
    this.globalListenersAttached = true;

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("online", this.handleOnline);
    }

    if (typeof BroadcastChannel !== "undefined") {
      try {
        this.channel = new BroadcastChannel(NOTIFICATION_SYNC_CHANNEL);
        this.channel.onmessage = (event: MessageEvent<NotificationSyncMessage>) => {
          const msg = event.data;
          if (!msg || msg.sourceId === this.sourceId) return;
          useNotificationStore.getState().applyCrossTabSync(msg);
        };
        registerNotificationCrossTabPoster((msg) => {
          try {
            this.channel?.postMessage({ ...msg, sourceId: this.sourceId } satisfies NotificationSyncMessage);
          } catch {
            // Ignore closed channel errors
          }
        });
      } catch {
        this.channel = null;
      }
    }
  }

  private detachGlobalListeners(): void {
    if (!this.globalListenersAttached) return;
    this.globalListenersAttached = false;

    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.handleOnline);
    }
    registerNotificationCrossTabPoster(null);
    if (this.channel) {
      try {
        this.channel.close();
      } catch {
        // Ignore close error
      }
      this.channel = null;
    }
    this.wasTabHidden = false;
  }

  private teardownSocket(): void {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.io.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.connectedUserId = null;
    this.hasConnectedOnce = false;
    this.isRefreshingSession = false;
  }

  private async attemptTokenRefreshAndReconnect(targetUserId: string): Promise<void> {
    const now = Date.now();
    if (this.isRefreshingSession || now - this.lastRefreshAttemptAt < REFRESH_COOLDOWN_MS) {
      return;
    }
    if (typeof axiosInstance?.post !== "function") {
      return;
    }

    this.isRefreshingSession = true;
    this.lastRefreshAttemptAt = now;

    try {
      const response = await axiosInstance.post("/auth/refresh-token");
      const refreshedUser = response?.data?.data?.user;
      if (refreshedUser?.id) {
        useAuthStore.getState().setUser(refreshedUser);
      }

      if (this.connectedUserId === targetUserId && this.socket && !this.socket.connected) {
        this.socket.connect();
      }
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 401 || status === 403) {
        useAuthStore.getState().clearAuth();
        this.teardownSocket();
      } else {
        useNotificationStore.getState().setConnectionStatus("reconnecting");
      }
    } finally {
      this.isRefreshingSession = false;
    }
  }

  private connectForUser(userId: string): void {
    const store = useNotificationStore.getState();

    if (this.connectedUserId === userId && this.socket) {
      return;
    }

    this.teardownSocket();
    this.connectedUserId = userId;
    this.hasConnectedOnce = false;
    this.lastRefreshAttemptAt = 0;

    store.setConnectionStatus("connecting");
    void store.fetchNotifications({ showLoading: true });

    const socket = io(getNotificationSocketBaseUrl(), {
      withCredentials: true,
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 30000,
      randomizationFactor: 0.5,
    });

    this.socket = socket;

    socket.on("connect", () => {
      if (this.socket !== socket || this.connectedUserId !== userId) return;

      const currentStore = useNotificationStore.getState();
      currentStore.setConnectionStatus("connected");
      this.lastRefreshAttemptAt = 0;

      if (this.hasConnectedOnce) {
        void currentStore.fetchNotifications({ showLoading: false });
      }
      this.hasConnectedOnce = true;
    });

    socket.on("disconnect", () => {
      if (this.socket !== socket) return;
      useNotificationStore.getState().setConnectionStatus("disconnected");
    });

    socket.io.on("reconnect_attempt", () => {
      if (this.socket !== socket) return;
      useNotificationStore.getState().setConnectionStatus("reconnecting");
    });

    socket.on("connect_error", (err: Error) => {
      if (this.socket !== socket || this.connectedUserId !== userId) return;

      const message = err?.message || "";
      if (message === "ACCOUNT_BLOCKED") {
        useNotificationStore.getState().setConnectionStatus("error");
        this.teardownSocket();
        useAuthStore.getState().clearAuth({ fromLogout: true });
        return;
      }

      if (message === "INVALID_OR_EXPIRED_TOKEN" || message === "UNAUTHORIZED") {
        useNotificationStore.getState().setConnectionStatus("reconnecting");
        void this.attemptTokenRefreshAndReconnect(userId);
        return;
      }

      useNotificationStore.getState().setConnectionStatus("reconnecting");
    });

    socket.on(NOTIFICATION_EVENT_NEW, (payload: NotificationItem) => {
      if (this.socket !== socket || this.connectedUserId !== userId) return;
      useNotificationStore.getState().receiveRealtimeNotification(payload);
    });
  }

  acquire(): void {
    this.consumerCount += 1;
    this.attachGlobalListeners();
  }

  syncUser(userId: string | null, enabled: boolean): void {
    const store = useNotificationStore.getState();
    store.syncForUser(userId);

    if (!enabled || !userId || this.consumerCount === 0) {
      this.teardownSocket();
      return;
    }

    this.connectForUser(userId);
  }

  release(): void {
    this.consumerCount = Math.max(0, this.consumerCount - 1);
    if (this.consumerCount === 0) {
      this.teardownSocket();
      this.detachGlobalListeners();
      useNotificationStore.getState().reset();
    }
  }
}

const notificationSocketManager = new NotificationSocketManager();

export function useNotificationSocket(enabled = true): {
  connectionStatus: NotificationSocketStatus;
} {
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const connectionStatus = useNotificationStore((state) => state.connectionStatus);

  useEffect(() => {
    notificationSocketManager.acquire();
    return () => {
      notificationSocketManager.release();
    };
  }, []);

  useEffect(() => {
    notificationSocketManager.syncUser(userId, enabled);
  }, [userId, enabled]);

  return { connectionStatus };
}
