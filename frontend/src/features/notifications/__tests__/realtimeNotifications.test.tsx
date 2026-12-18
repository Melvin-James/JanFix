import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, Link } from "react-router-dom";
import { io } from "socket.io-client";
import { NotificationBell } from "../components/NotificationBell";
import { NotificationSocketManager } from "../components/NotificationSocketManager";
import * as notificationService from "../services/notificationService";
import { useNotificationStore } from "../store/notificationStore";
import { useAuthStore } from "../../../store/authStore";
import axiosInstance from "../../../api/axios";
import type { AuthUser } from "../../auth/types/authUser";
import type { NotificationItem } from "../types/notificationTypes";

type ListenerFn = (...args: unknown[]) => void;

class MockSocket {
  connected = false;
  private listeners = new Map<string, Set<ListenerFn>>();
  private managerListeners = new Map<string, Set<ListenerFn>>();

  io = {
    on: vi.fn((event: string, fn: ListenerFn) => {
      if (!this.managerListeners.has(event)) {
        this.managerListeners.set(event, new Set());
      }
      this.managerListeners.get(event)!.add(fn);
      return this.io;
    }),
    off: vi.fn((event: string, fn?: ListenerFn) => {
      if (!fn) {
        this.managerListeners.delete(event);
      } else {
        this.managerListeners.get(event)?.delete(fn);
      }
      return this.io;
    }),
    removeAllListeners: vi.fn((event?: string) => {
      if (event) {
        this.managerListeners.delete(event);
      } else {
        this.managerListeners.clear();
      }
      return this.io;
    }),
  };

  on = vi.fn((event: string, fn: ListenerFn) => {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(fn);
    return this;
  });

  off = vi.fn((event: string, fn?: ListenerFn) => {
    if (!fn) {
      this.listeners.delete(event);
    } else {
      this.listeners.get(event)?.delete(fn);
    }
    return this;
  });

  removeAllListeners = vi.fn((event?: string) => {
    if (event) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
    return this;
  });

  emit = vi.fn();

  connect = vi.fn(() => {
    this.connected = true;
    this.trigger("connect");
    return this;
  });

  disconnect = vi.fn(() => {
    const wasConnected = this.connected;
    this.connected = false;
    if (wasConnected) {
      this.trigger("disconnect", "io client disconnect");
    }
    return this;
  });

  trigger(event: string, ...args: unknown[]): void {
    if (event === "connect") {
      this.connected = true;
    } else if (event === "disconnect") {
      this.connected = false;
    }
    for (const fn of this.listeners.get(event) ?? []) {
      fn(...args);
    }
  }

  triggerManager(event: string, ...args: unknown[]): void {
    for (const fn of this.managerListeners.get(event) ?? []) {
      fn(...args);
    }
  }
}

const mockSockets: MockSocket[] = [];

vi.mock("socket.io-client", () => ({
  io: vi.fn(() => {
    const sock = new MockSocket();
    mockSockets.push(sock);
    return sock;
  }),
}));

vi.mock("../services/notificationService", () => ({
  getNotifications: vi.fn(),
  markNotificationAsRead: vi.fn(),
  markAllNotificationsAsRead: vi.fn(),
}));

vi.mock("../../../api/axios", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

const mockedIo = vi.mocked(io);
const mockedGetNotifications = vi.mocked(notificationService.getNotifications);
const mockedMarkAsRead = vi.mocked(notificationService.markNotificationAsRead);
const mockedMarkAllAsRead = vi.mocked(notificationService.markAllNotificationsAsRead);
const mockedAxiosPost = vi.mocked(axiosInstance.post);

const citizenUser: AuthUser = {
  id: "user-1",
  fullName: "Asha Citizen",
  email: "asha@janfix.test",
  roles: ["USER"],
  isVerified: true,
  activeMode: "USER",
};

const secondUser: AuthUser = {
  id: "user-2",
  fullName: "Ravi Citizen",
  email: "ravi@janfix.test",
  roles: ["USER"],
  isVerified: true,
  activeMode: "USER",
};

function makeNotification(overrides: Partial<NotificationItem> = {}): NotificationItem {
  return {
    id: "notif-1",
    recipientId: "user-1",
    type: "PROPOSAL_SELECTED",
    title: "Proposal Selected",
    message: "Your proposal was selected for Main Street Repair.",
    issueId: "issue-1",
    isRead: false,
    createdAt: "2026-12-18T05:00:00.000Z",
    ...overrides,
  };
}

describe("Real-Time Socket.IO Notifications Frontend Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSockets.length = 0;
    useNotificationStore.getState().reset();
    useAuthStore.setState({
      user: citizenUser,
      activeMode: "USER",
      isAuthLoading: false,
    });
    mockedGetNotifications.mockResolvedValue({
      notifications: [
        makeNotification({
          id: "notif-initial-1",
          title: "Initial Unread Notice",
          isRead: false,
          createdAt: "2026-12-18T04:00:00.000Z",
        }),
      ],
      unreadCount: 1,
      pagination: { totalItems: 1, page: 1, pageSize: 10, totalPages: 1 },
    });
    mockedMarkAsRead.mockResolvedValue({
      id: "notif-initial-1",
      isRead: true,
      readAt: "2026-12-18T05:10:00.000Z",
    });
    mockedMarkAllAsRead.mockResolvedValue({ updatedCount: 1 });
  });

  afterEach(() => {
    vi.useRealTimers();
    useNotificationStore.getState().reset();
    useAuthStore.setState({ user: null, activeMode: "USER", isAuthLoading: false });
  });

  it("loads initial notifications via REST, connects a single cookie-authenticated socket, and does not connect when logged out", async () => {
    useAuthStore.setState({ user: null, activeMode: "USER", isAuthLoading: false });

    const { rerender } = render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>
    );

    expect(mockedGetNotifications).not.toHaveBeenCalled();
    expect(mockedIo).not.toHaveBeenCalled();

    // User authenticates
    act(() => {
      useAuthStore.getState().setUser(citizenUser);
    });
    rerender(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mockedGetNotifications).toHaveBeenCalledTimes(1);
    });
    expect(mockedIo).toHaveBeenCalledTimes(1);
    expect(mockedIo).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        withCredentials: true,
        reconnection: true,
      })
    );

    const sock = mockSockets[0]!;
    act(() => {
      sock.trigger("connect");
    });

    // Frontend must never emit a client-selected user room join
    expect(sock.emit).not.toHaveBeenCalled();

    // Badge shows initial unread count = 1
    expect(screen.getByText("1")).toBeInTheDocument();

    // Opening bell displays initial notification immediately without extra REST call
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByText("Initial Unread Notice")).toBeInTheDocument();
    expect(mockedGetNotifications).toHaveBeenCalledTimes(1);
  });

  it("reuses a single socket connection across route navigation and multiple NotificationBell renders", async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/page-a"]}>
        <NotificationSocketManager />
        <Routes>
          <Route
            path="/page-a"
            element={
              <div>
                <NotificationBell />
                <Link to="/page-b">Go Page B</Link>
              </div>
            }
          />
          <Route
            path="/page-b"
            element={
              <div>
                <NotificationBell />
              </div>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mockedGetNotifications).toHaveBeenCalledTimes(1);
      expect(mockSockets.length).toBe(1);
    });

    const sock = mockSockets[0]!;
    act(() => {
      sock.trigger("connect");
    });

    await user.click(screen.getByRole("link", { name: "Go Page B" }));

    expect(mockSockets.length).toBe(1);
    expect(sock.disconnect).not.toHaveBeenCalled();
    expect(mockedGetNotifications).toHaveBeenCalledTimes(1);
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("updates unread badge and notification list immediately on notification:new and deduplicates repeated or foreign events", async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mockSockets.length).toBe(1);
    });
    const sock = mockSockets[0]!;
    act(() => {
      sock.trigger("connect");
    });

    await waitFor(() => {
      expect(screen.getByText("1")).toBeInTheDocument();
    });

    const liveNotif = makeNotification({
      id: "notif-live-2",
      recipientId: "user-1",
      type: "GOAL_REACHED",
      title: "Funding Goal Reached!",
      message: "Project funding reached 100%.",
      createdAt: "2026-12-18T05:05:00.000Z",
    });

    // Emit live event
    act(() => {
      sock.trigger("notification:new", liveNotif);
    });

    // Badge immediately becomes 2
    expect(screen.getByText("2")).toBeInTheDocument();

    // Duplicate delivery of same ID must NOT increment badge or duplicate item
    act(() => {
      sock.trigger("notification:new", liveNotif);
      sock.trigger(
        "notification:new",
        makeNotification({
          id: "notif-initial-1",
          recipientId: "user-1",
          title: "Initial Unread Notice",
        })
      );
      // Event for another user must be ignored defensively
      sock.trigger(
        "notification:new",
        makeNotification({
          id: "notif-other-user",
          recipientId: "user-999",
          title: "Secret Other User Notification",
        })
      );
    });

    expect(screen.getByText("2")).toBeInTheDocument();

    // Open dropdown and verify new item appears at the top once, without foreign notification
    await user.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getAllByText("Funding Goal Reached!")).toHaveLength(1);
    expect(screen.getAllByText("Initial Unread Notice")).toHaveLength(1);
    expect(screen.queryByText("Secret Other User Notification")).not.toBeInTheDocument();
  });

  it("does not overwrite real-time notifications arriving while an initial REST fetch is in flight", async () => {
    let resolveInitialFetch!: (val: Awaited<ReturnType<typeof notificationService.getNotifications>>) => void;
    mockedGetNotifications.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveInitialFetch = resolve;
        })
    );

    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mockSockets.length).toBe(1);
    });
    const sock = mockSockets[0]!;
    act(() => {
      sock.trigger("connect");
    });

    // Real-time event arrives before initial REST completes
    act(() => {
      sock.trigger(
        "notification:new",
        makeNotification({
          id: "notif-race-live",
          title: "In-Flight Live Notification",
          createdAt: "2026-12-18T05:09:00.000Z",
        })
      );
    });

    expect(screen.getByText("1")).toBeInTheDocument();

    // Stale REST snapshot resolves without notif-race-live
    await act(async () => {
      resolveInitialFetch({
        notifications: [
          makeNotification({
            id: "notif-rest-old",
            title: "Older Persisted Notification",
            createdAt: "2026-12-18T03:00:00.000Z",
          }),
        ],
        unreadCount: 1,
        pagination: { totalItems: 1, page: 1, pageSize: 10, totalPages: 1 },
      });
    });

    // Both must be preserved and unreadCount must be 2
    expect(screen.getByText("2")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByText("In-Flight Live Notification")).toBeInTheDocument();
    expect(screen.getByText("Older Persisted Notification")).toBeInTheDocument();
  });

  it("handles mark-as-read and mark-all-as-read immediately and rolls back on failure", async () => {
    mockedGetNotifications.mockResolvedValueOnce({
      notifications: [
        makeNotification({ id: "n1", title: "First Item", isRead: false }),
        makeNotification({
          id: "n2",
          title: "Second Item",
          isRead: false,
          createdAt: "2026-12-18T03:30:00.000Z",
        }),
      ],
      unreadCount: 2,
      pagination: { totalItems: 2, page: 1, pageSize: 10, totalPages: 1 },
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("2")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Notifications" }));
    const markReadButtons = screen.getAllByTitle("Mark as read");
    expect(markReadButtons).toHaveLength(2);

    // Mark first notification read
    await user.click(markReadButtons[0]!);
    expect(mockedMarkAsRead).toHaveBeenCalledWith("n1");
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getAllByTitle("Mark as read")).toHaveLength(1);

    // Mark all as read
    await user.click(screen.getByRole("button", { name: /Mark all as read/i }));
    expect(mockedMarkAllAsRead).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("1")).not.toBeInTheDocument();
    expect(screen.queryByTitle("Mark as read")).not.toBeInTheDocument();

    // Verify rollback when mark-as-read API fails
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const sock = mockSockets[0]!;
    act(() => {
      sock.trigger("connect");
      sock.trigger(
        "notification:new",
        makeNotification({ id: "n3", title: "Fail Rollback Item", isRead: false })
      );
    });
    expect(screen.getByText("1")).toBeInTheDocument();
    mockedMarkAsRead.mockRejectedValueOnce(new Error("Network error"));
    await user.click(screen.getByTitle("Mark as read"));
    await waitFor(() => {
      expect(screen.getByText("1")).toBeInTheDocument();
      expect(screen.getByTitle("Mark as read")).toBeInTheDocument();
    });
    errSpy.mockRestore();
  });

  it("synchronizes missed notifications on socket reconnect and tab visibility recovery without duplicates", async () => {
    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mockedGetNotifications).toHaveBeenCalledTimes(1);
      expect(mockSockets.length).toBe(1);
    });

    const sock = mockSockets[0]!;
    act(() => {
      sock.trigger("connect");
    });

    // Simulate network drop and reconnect while a missed notification was created server-side
    mockedGetNotifications.mockResolvedValueOnce({
      notifications: [
        makeNotification({
          id: "notif-missed-during-drop",
          title: "Missed Notification",
          isRead: false,
          createdAt: "2026-12-18T05:20:00.000Z",
        }),
        makeNotification({
          id: "notif-initial-1",
          title: "Initial Unread Notice",
          isRead: false,
          createdAt: "2026-12-18T04:00:00.000Z",
        }),
      ],
      unreadCount: 2,
      pagination: { totalItems: 2, page: 1, pageSize: 10, totalPages: 1 },
    });

    act(() => {
      sock.trigger("disconnect", "transport close");
      sock.triggerManager("reconnect_attempt", 1);
      sock.trigger("connect");
    });

    await waitFor(() => {
      expect(mockedGetNotifications).toHaveBeenCalledTimes(2);
      expect(screen.getByText("2")).toBeInTheDocument();
    });

    // Simulate tab suspended (hidden) then active again (visible)
    mockedGetNotifications.mockResolvedValueOnce({
      notifications: [
        makeNotification({
          id: "notif-tab-resume",
          title: "Resumed Tab Notice",
          isRead: false,
          createdAt: "2026-12-18T05:25:00.000Z",
        }),
      ],
      unreadCount: 3,
      pagination: { totalItems: 3, page: 1, pageSize: 10, totalPages: 1 },
    });

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    await waitFor(() => {
      expect(mockedGetNotifications).toHaveBeenCalledTimes(3);
      expect(screen.getByText("3")).toBeInTheDocument();
    });
  });

  it("refreshes access token on INVALID_OR_EXPIRED_TOKEN connect_error and disconnects cleanly on logout, account switch, and unmount", async () => {
    const { unmount } = render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mockSockets.length).toBe(1);
    });

    const sock1 = mockSockets[0]!;
    mockedAxiosPost.mockResolvedValueOnce({
      data: { data: { user: citizenUser } },
    });

    act(() => {
      sock1.trigger("connect_error", new Error("INVALID_OR_EXPIRED_TOKEN"));
    });

    await waitFor(() => {
      expect(mockedAxiosPost).toHaveBeenCalledWith("/auth/refresh-token");
      expect(sock1.connect).toHaveBeenCalled();
    });

    // Account switch: user-1 -> user-2 disconnects sock1 and connects sock2 with fresh user-2 data
    mockedGetNotifications.mockResolvedValueOnce({
      notifications: [
        makeNotification({
          id: "u2-notif",
          recipientId: "user-2",
          title: "Ravi Specific Notice",
          isRead: false,
        }),
      ],
      unreadCount: 1,
      pagination: { totalItems: 1, page: 1, pageSize: 10, totalPages: 1 },
    });

    act(() => {
      useAuthStore.getState().setUser(secondUser);
    });

    await waitFor(() => {
      expect(sock1.disconnect).toHaveBeenCalled();
      expect(mockSockets.length).toBe(2);
      expect(mockedGetNotifications).toHaveBeenCalledTimes(2);
    });

    const sock2 = mockSockets[1]!;
    act(() => {
      sock2.trigger("connect");
    });

    // Logout disconnects sock2 and clears notification state immediately
    act(() => {
      useAuthStore.getState().clearAuth({ fromLogout: true });
    });

    await waitFor(() => {
      expect(sock2.disconnect).toHaveBeenCalled();
      expect(useNotificationStore.getState().notifications).toEqual([]);
      expect(useNotificationStore.getState().unreadCount).toBe(0);
    });

    unmount();
  });

  it("syncs mark-as-read across browser tabs via BroadcastChannel without corrupting unread count", async () => {
    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("1")).toBeInTheDocument();
    });

    // Simulate another tab posting a MARK_READ sync message on the same user
    if (typeof BroadcastChannel !== "undefined") {
      const otherTabChannel = new BroadcastChannel("janfix_notifications");
      act(() => {
        otherTabChannel.postMessage({
          type: "MARK_READ",
          userId: "user-1",
          id: "notif-initial-1",
          sourceId: "other-tab-id",
        });
      });

      await waitFor(() => {
        expect(screen.queryByText("1")).not.toBeInTheDocument();
      });
      otherTabChannel.close();
    } else {
      // Fallback check directly via store action if BroadcastChannel is absent
      act(() => {
        useNotificationStore.getState().applyCrossTabSync({
          type: "MARK_READ",
          userId: "user-1",
          id: "notif-initial-1",
          sourceId: "other-tab-id",
        });
      });
      expect(screen.queryByText("1")).not.toBeInTheDocument();
    }
  });

  it("does not poll /notifications repeatedly over time after migration", async () => {
    vi.useFakeTimers();

    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>
    );

    // Flush initial effect + initial REST promise
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockedGetNotifications).toHaveBeenCalledTimes(1);

    const sock = mockSockets[0]!;
    act(() => {
      sock.trigger("connect");
    });

    // Advance 2 full minutes (4x the legacy 30s polling interval)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });

    expect(mockedGetNotifications).toHaveBeenCalledTimes(1);
  });

  it("caps badge at 9+ when unreadCount exceeds 9 and disconnects on failed 401 token refresh", async () => {
    mockedGetNotifications.mockResolvedValueOnce({
      notifications: [makeNotification({ id: "n-cap-1", isRead: false })],
      unreadCount: 9,
      pagination: { totalItems: 9, page: 1, pageSize: 10, totalPages: 1 },
    });

    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("9")).toBeInTheDocument();
      expect(mockSockets.length).toBe(1);
    });

    const sock = mockSockets[0]!;
    act(() => {
      sock.trigger("connect");
      sock.trigger(
        "notification:new",
        makeNotification({ id: "n-cap-2", title: "Tenth Unread" })
      );
    });

    expect(screen.getByText("9+")).toBeInTheDocument();

    // If token refresh rejects with 401, auth is cleared and socket disconnects
    mockedAxiosPost.mockRejectedValueOnce({ response: { status: 401 } });
    act(() => {
      sock.trigger("connect_error", new Error("INVALID_OR_EXPIRED_TOKEN"));
    });

    await waitFor(() => {
      expect(useAuthStore.getState().user).toBeNull();
      expect(sock.disconnect).toHaveBeenCalled();
    });
  });
});
