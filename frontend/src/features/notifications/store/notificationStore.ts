import { create } from "zustand";
import {
  getNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from "../services/notificationService";
import type {
  NotificationItem,
  NotificationSocketStatus,
  NotificationSyncMessage,
  NotificationSyncPayload,
} from "../types/notificationTypes";
import { useAuthStore } from "../../../store/authStore";

const MAX_RETAINED_NOTIFICATIONS = 50;

type InFlightOp =
  | { kind: "realtime"; item: NotificationItem }
  | { kind: "read"; id: string }
  | { kind: "readAll" };

interface InFlightFetchTracker {
  ops: InFlightOp[];
}

let fetchSeq = 0;
let sessionEpoch = 0;
const inFlightFetches = new Map<number, InFlightFetchTracker>();
const knownNotificationIds = new Set<string>();
let crossTabPoster: ((message: NotificationSyncPayload) => void) | null = null;

export function registerNotificationCrossTabPoster(
  poster: ((message: NotificationSyncPayload) => void) | null
): void {
  crossTabPoster = poster;
}

function recordInFlightOp(op: InFlightOp): void {
  for (const tracker of inFlightFetches.values()) {
    tracker.ops.push(op);
  }
}

function sortNewestFirst(items: NotificationItem[]): NotificationItem[] {
  return [...items]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, MAX_RETAINED_NOTIFICATIONS);
}

export interface NotificationState {
  notifications: NotificationItem[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  activeUserId: string | null;
  hasLoadedInitial: boolean;
  connectionStatus: NotificationSocketStatus;

  syncForUser: (userId: string | null) => void;
  fetchNotifications: (options?: { showLoading?: boolean }) => Promise<void>;
  receiveRealtimeNotification: (item: NotificationItem) => void;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  applyCrossTabSync: (message: NotificationSyncMessage) => void;
  setConnectionStatus: (status: NotificationSocketStatus) => void;
  reset: () => void;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  notifications: [],
  unreadCount: 0,
  loading: false,
  error: null,
  activeUserId: null,
  hasLoadedInitial: false,
  connectionStatus: "disconnected",

  syncForUser: (userId) => {
    if (!userId) {
      get().reset();
      return;
    }

    if (get().activeUserId === userId) {
      return;
    }

    sessionEpoch += 1;
    inFlightFetches.clear();
    knownNotificationIds.clear();

    set({
      notifications: [],
      unreadCount: 0,
      loading: false,
      error: null,
      activeUserId: userId,
      hasLoadedInitial: false,
      connectionStatus: "disconnected",
    });
  },

  fetchNotifications: async (options) => {
    const showLoading = Boolean(options?.showLoading);
    const expectedUserId =
      get().activeUserId ?? useAuthStore.getState().user?.id ?? null;

    if (!expectedUserId) {
      return;
    }

    const myEpoch = sessionEpoch;
    const mySeq = ++fetchSeq;
    inFlightFetches.set(mySeq, { ops: [] });

    if (showLoading && !get().hasLoadedInitial) {
      set({ loading: true, error: null });
    }

    try {
      const data = await getNotifications(1, 10);

      const tracker = inFlightFetches.get(mySeq);
      inFlightFetches.delete(mySeq);

      const currentAuthUserId = useAuthStore.getState().user?.id ?? null;
      if (
        myEpoch !== sessionEpoch ||
        mySeq !== fetchSeq ||
        (currentAuthUserId !== null && currentAuthUserId !== expectedUserId)
      ) {
        return;
      }

      const serverItems = Array.isArray(data?.notifications) ? data.notifications : [];
      const mergedMap = new Map<string, NotificationItem>();
      for (const item of serverItems) {
        if (item?.id) {
          mergedMap.set(item.id, item);
        }
      }

      let reconciledUnread =
        typeof data?.unreadCount === "number" ? Math.max(0, data.unreadCount) : 0;

      // Replay real-time events and local read actions that occurred while this REST request was in flight.
      if (tracker) {
        for (const op of tracker.ops) {
          if (op.kind === "realtime") {
            if (!mergedMap.has(op.item.id)) {
              mergedMap.set(op.item.id, op.item);
              if (!op.item.isRead) {
                reconciledUnread += 1;
              }
            }
          } else if (op.kind === "read") {
            const target = mergedMap.get(op.id);
            if (target && !target.isRead) {
              mergedMap.set(op.id, {
                ...target,
                isRead: true,
                readAt: target.readAt ?? new Date().toISOString(),
              });
              reconciledUnread = Math.max(0, reconciledUnread - 1);
            }
          } else if (op.kind === "readAll") {
            const nowIso = new Date().toISOString();
            for (const [id, item] of mergedMap.entries()) {
              if (!item.isRead) {
                mergedMap.set(id, {
                  ...item,
                  isRead: true,
                  readAt: item.readAt ?? nowIso,
                });
              }
            }
            reconciledUnread = 0;
          }
        }
      }

      const sorted = sortNewestFirst(Array.from(mergedMap.values()));
      for (const item of sorted) {
        knownNotificationIds.add(item.id);
      }

      set({
        notifications: sorted,
        unreadCount: reconciledUnread,
        loading: false,
        hasLoadedInitial: true,
        error: null,
      });
    } catch {
      inFlightFetches.delete(mySeq);
      if (myEpoch === sessionEpoch && mySeq === fetchSeq) {
        set({
          loading: false,
          error: "Unable to load notifications",
        });
      }
    }
  },

  receiveRealtimeNotification: (item) => {
    if (!item || !item.id) {
      return;
    }

    const currentUserId =
      useAuthStore.getState().user?.id ?? get().activeUserId ?? null;
    if (!currentUserId) {
      return;
    }
    if (item.recipientId && item.recipientId !== currentUserId) {
      return;
    }

    recordInFlightOp({ kind: "realtime", item });

    if (
      knownNotificationIds.has(item.id) ||
      get().notifications.some((n) => n.id === item.id)
    ) {
      return;
    }

    knownNotificationIds.add(item.id);

    set((state) => {
      if (state.notifications.some((n) => n.id === item.id)) {
        return state;
      }

      return {
        notifications: sortNewestFirst([item, ...state.notifications]),
        unreadCount: item.isRead ? state.unreadCount : state.unreadCount + 1,
      };
    });
  },

  markAsRead: async (id) => {
    if (!id) return;

    const state = get();
    const target = state.notifications.find((n) => n.id === id);
    if (target?.isRead) {
      return;
    }

    const myEpoch = sessionEpoch;
    const wasUnread = target ? !target.isRead : state.unreadCount > 0;
    const prevSnapshot = target ? { ...target } : null;

    recordInFlightOp({ kind: "read", id });

    const nowIso = new Date().toISOString();
    set((curr) => ({
      notifications: curr.notifications.map((n) =>
        n.id === id ? { ...n, isRead: true, readAt: n.readAt ?? nowIso } : n
      ),
      unreadCount: wasUnread ? Math.max(0, curr.unreadCount - 1) : curr.unreadCount,
    }));

    try {
      await markNotificationAsRead(id);
      if (myEpoch === sessionEpoch && state.activeUserId) {
        crossTabPoster?.({
          type: "MARK_READ",
          userId: state.activeUserId,
          id,
        });
      }
    } catch (err) {
      if (myEpoch === sessionEpoch) {
        set((curr) => ({
          notifications: curr.notifications.map((n) =>
            n.id === id && prevSnapshot ? prevSnapshot : n
          ),
          unreadCount: wasUnread ? curr.unreadCount + 1 : curr.unreadCount,
        }));
      }
      console.error("Failed to mark notification as read", err);
    }
  },

  markAllAsRead: async () => {
    const state = get();
    const myEpoch = sessionEpoch;
    const prevNotifications = state.notifications;
    const prevUnreadCount = state.unreadCount;

    if (prevUnreadCount === 0 && prevNotifications.every((n) => n.isRead)) {
      return;
    }

    recordInFlightOp({ kind: "readAll" });

    const nowIso = new Date().toISOString();
    set((curr) => ({
      notifications: curr.notifications.map((n) =>
        n.isRead ? n : { ...n, isRead: true, readAt: n.readAt ?? nowIso }
      ),
      unreadCount: 0,
    }));

    try {
      await markAllNotificationsAsRead();
      if (myEpoch === sessionEpoch && state.activeUserId) {
        crossTabPoster?.({
          type: "MARK_ALL_READ",
          userId: state.activeUserId,
        });
      }
    } catch (err) {
      if (myEpoch === sessionEpoch) {
        const unreadRollbackIds = new Set(
          prevNotifications.filter((n) => !n.isRead).map((n) => n.id)
        );
        set((curr) => ({
          notifications: curr.notifications.map((n) =>
            unreadRollbackIds.has(n.id) ? { ...n, isRead: false, readAt: undefined } : n
          ),
          unreadCount: prevUnreadCount + curr.unreadCount,
        }));
      }
      console.error("Failed to mark all as read", err);
    }
  },

  applyCrossTabSync: (message) => {
    const currentUserId =
      get().activeUserId ?? useAuthStore.getState().user?.id ?? null;
    if (!currentUserId || message.userId !== currentUserId) {
      return;
    }

    if (message.type === "MARK_READ") {
      const target = get().notifications.find((n) => n.id === message.id);
      if (target && !target.isRead) {
        recordInFlightOp({ kind: "read", id: message.id });
        set((curr) => ({
          notifications: curr.notifications.map((n) =>
            n.id === message.id
              ? { ...n, isRead: true, readAt: n.readAt ?? new Date().toISOString() }
              : n
          ),
          unreadCount: Math.max(0, curr.unreadCount - 1),
        }));
      }
    } else if (message.type === "MARK_ALL_READ") {
      recordInFlightOp({ kind: "readAll" });
      const nowIso = new Date().toISOString();
      set((curr) => ({
        notifications: curr.notifications.map((n) =>
          n.isRead ? n : { ...n, isRead: true, readAt: n.readAt ?? nowIso }
        ),
        unreadCount: 0,
      }));
    }
  },

  setConnectionStatus: (status) => {
    set({ connectionStatus: status });
  },

  reset: () => {
    sessionEpoch += 1;
    inFlightFetches.clear();
    knownNotificationIds.clear();
    set({
      notifications: [],
      unreadCount: 0,
      loading: false,
      error: null,
      activeUserId: null,
      hasLoadedInitial: false,
      connectionStatus: "disconnected",
    });
  },
}));
