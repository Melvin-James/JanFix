import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { io } from "socket.io-client";
import {
  getSocketBaseUrl,
  useCommunityChatSocket,
} from "../useCommunityChatSocket";
import type { CommunityChatMessage } from "../../types/chat";

type ListenerFn = (...args: unknown[]) => void;

class MockChatSocket {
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
  };

  on = vi.fn((event: string, fn: ListenerFn) => {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(fn);
    return this;
  });

  emit = vi.fn();

  disconnect = vi.fn(() => {
    this.connected = false;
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

const mockSockets: MockChatSocket[] = [];

vi.mock("socket.io-client", () => ({
  io: vi.fn(() => {
    const sock = new MockChatSocket();
    mockSockets.push(sock);
    return sock;
  }),
}));

const mockedIo = vi.mocked(io);

const EXPECTED_SOCKET_OPTIONS = {
  withCredentials: true,
  transports: ["websocket", "polling"],
  reconnection: true,
  reconnectionAttempts: 5,
  reconnectionDelay: 1000,
};

const originalLocationDescriptor = Object.getOwnPropertyDescriptor(
  window,
  "location"
);

function setWindowOrigin(origin: string): void {
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: {
      ...window.location,
      origin,
    },
  });
}

describe("getSocketBaseUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    if (originalLocationDescriptor) {
      Object.defineProperty(window, "location", originalLocationDescriptor);
    }
  });

  it("extracts origin from absolute API URLs for local and custom API hosts", () => {
    setWindowOrigin("http://localhost:5173");

    vi.stubEnv("VITE_API_BASE_URL", "http://localhost:5000/api/v1");
    expect(getSocketBaseUrl()).toBe("http://localhost:5000");

    vi.stubEnv("VITE_API_BASE_URL", "https://api.janfix.example.com:8443/api/v1");
    expect(getSocketBaseUrl()).toBe("https://api.janfix.example.com:8443");

    vi.stubEnv("VITE_API_BASE_URL", "  http://localhost:5000/api/v1  ");
    expect(getSocketBaseUrl()).toBe("http://localhost:5000");
  });

  it("derives origin from window.location.origin when VITE_API_BASE_URL is relative", () => {
    setWindowOrigin("https://janfix.example.com");

    vi.stubEnv("VITE_API_BASE_URL", "/api/v1");
    expect(getSocketBaseUrl()).toBe("https://janfix.example.com");

    vi.stubEnv("VITE_API_BASE_URL", "api/v1");
    expect(getSocketBaseUrl()).toBe("https://janfix.example.com");

    setWindowOrigin("http://localhost:8080");
    vi.stubEnv("VITE_API_BASE_URL", "/api/v1");
    expect(getSocketBaseUrl()).toBe("http://localhost:8080");
  });

  it("falls back to http://localhost:5000 when VITE_API_BASE_URL is missing or blank", () => {
    setWindowOrigin("https://janfix.example.com");

    vi.stubEnv("VITE_API_BASE_URL", undefined);
    expect(getSocketBaseUrl()).toBe("http://localhost:5000");

    vi.stubEnv("VITE_API_BASE_URL", "");
    expect(getSocketBaseUrl()).toBe("http://localhost:5000");

    vi.stubEnv("VITE_API_BASE_URL", "   ");
    expect(getSocketBaseUrl()).toBe("http://localhost:5000");
  });

  it("falls back to http://localhost:5000 when window is unavailable for relative URLs while preserving absolute URLs", () => {
    try {
      vi.stubGlobal("window", undefined);

      vi.stubEnv("VITE_API_BASE_URL", "/api/v1");
      expect(getSocketBaseUrl()).toBe("http://localhost:5000");

      vi.stubEnv("VITE_API_BASE_URL", "https://api.janfix.example.com/api/v1");
      expect(getSocketBaseUrl()).toBe("https://api.janfix.example.com");

      vi.stubEnv("VITE_API_BASE_URL", undefined);
      expect(getSocketBaseUrl()).toBe("http://localhost:5000");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("falls back to http://localhost:5000 for opaque origins or malformed URLs", () => {
    setWindowOrigin("null");
    vi.stubEnv("VITE_API_BASE_URL", "/api/v1");
    expect(getSocketBaseUrl()).toBe("http://localhost:5000");

    setWindowOrigin("https://janfix.example.com");
    vi.stubEnv("VITE_API_BASE_URL", "http://[invalid");
    expect(getSocketBaseUrl()).toBe("http://localhost:5000");

    vi.stubEnv("VITE_API_BASE_URL", "javascript:alert(1)");
    expect(getSocketBaseUrl()).toBe("http://localhost:5000");
  });
});

describe("useCommunityChatSocket", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSockets.length = 0;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    if (originalLocationDescriptor) {
      Object.defineProperty(window, "location", originalLocationDescriptor);
    }
  });

  it("connects with absolute VITE_API_BASE_URL origin and standard Socket.IO options", () => {
    setWindowOrigin("http://localhost:5173");
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost:5000/api/v1");

    const { unmount } = renderHook(() =>
      useCommunityChatSocket({
        issueId: "issue-123",
        enabled: true,
        onNewMessage: vi.fn(),
      })
    );

    expect(mockedIo).toHaveBeenCalledTimes(1);
    expect(mockedIo).toHaveBeenCalledWith(
      "http://localhost:5000",
      EXPECTED_SOCKET_OPTIONS
    );

    unmount();
  });

  it("connects using window.location.origin when VITE_API_BASE_URL is a relative path", () => {
    setWindowOrigin("https://app.janfix.example.com");
    vi.stubEnv("VITE_API_BASE_URL", "/api/v1");

    const { unmount } = renderHook(() =>
      useCommunityChatSocket({
        issueId: "issue-456",
        enabled: true,
        onNewMessage: vi.fn(),
      })
    );

    expect(mockedIo).toHaveBeenCalledTimes(1);
    expect(mockedIo).toHaveBeenCalledWith(
      "https://app.janfix.example.com",
      EXPECTED_SOCKET_OPTIONS
    );

    unmount();
  });

  it("falls back to http://localhost:5000 when VITE_API_BASE_URL is missing", () => {
    setWindowOrigin("https://app.janfix.example.com");
    vi.stubEnv("VITE_API_BASE_URL", undefined);

    const { unmount } = renderHook(() =>
      useCommunityChatSocket({
        issueId: "issue-789",
        enabled: true,
        onNewMessage: vi.fn(),
      })
    );

    expect(mockedIo).toHaveBeenCalledTimes(1);
    expect(mockedIo).toHaveBeenCalledWith(
      "http://localhost:5000",
      EXPECTED_SOCKET_OPTIONS
    );

    unmount();
  });

  it("preserves room join, reconnection, message delivery, sending, and cleanup behaviour", async () => {
    setWindowOrigin("https://app.janfix.example.com");
    vi.stubEnv("VITE_API_BASE_URL", "/api/v1");

    const onNewMessage = vi.fn();
    const onReconnect = vi.fn();
    const onError = vi.fn();

    const { result, unmount } = renderHook(() =>
      useCommunityChatSocket({
        issueId: "issue-chat-1",
        enabled: true,
        onNewMessage,
        onReconnect,
        onError,
      })
    );

    expect(result.current.connectionStatus).toBe("connecting");
    const sock = mockSockets[0]!;

    // Sending before connect fails gracefully
    const offlineSend = await result.current.sendMessage("hello", "cid-0");
    expect(offlineSend).toEqual({
      ok: false,
      error: "Not connected to chat server",
    });

    // Initial connect emits activity:join and updates status via ack
    act(() => {
      sock.trigger("connect");
    });

    expect(sock.emit).toHaveBeenCalledWith(
      "activity:join",
      { issueId: "issue-chat-1" },
      expect.any(Function)
    );
    expect(onReconnect).not.toHaveBeenCalled();

    const joinAck = sock.emit.mock.calls[0]?.[2] as (res: {
      ok: boolean;
      error?: string;
    }) => void;
    act(() => {
      joinAck({ ok: true });
    });
    expect(result.current.connectionStatus).toBe("connected");

    // Incoming chat message and socket error events
    const incomingMsg: CommunityChatMessage = {
      id: "msg-1",
      roomId: "room-1",
      issueId: "issue-chat-1",
      senderId: "user-2",
      senderName: "Asha",
      message: "On my way",
      messageType: "TEXT",
      createdAt: "2026-12-23T10:00:00.000Z",
    };
    act(() => {
      sock.trigger("message:new", incomingMsg);
      sock.trigger("message:error", { message: "Rate limit exceeded" });
    });
    expect(onNewMessage).toHaveBeenCalledWith(incomingMsg);
    expect(onError).toHaveBeenCalledWith("Rate limit exceeded");

    // Sending a message while connected emits message:send and resolves ack
    const sendPromise = result.current.sendMessage("Great!", "cid-1");
    const sendCall = sock.emit.mock.calls.find(
      (call) => call[0] === "message:send"
    );
    expect(sendCall?.[1]).toEqual({
      issueId: "issue-chat-1",
      message: "Great!",
      clientMessageId: "cid-1",
    });
    const sendAck = sendCall?.[2] as (res: {
      ok: boolean;
      error?: { message?: string };
    }) => void;
    sendAck({ ok: true });
    await expect(sendPromise).resolves.toEqual({ ok: true });

    const failedSendPromise = result.current.sendMessage("Blocked", "cid-2");
    const failedSendCall = sock.emit.mock.calls.filter(
      (call) => call[0] === "message:send"
    )[1];
    const failedSendAck = failedSendCall?.[2] as (res: {
      ok: boolean;
      error?: { message?: string };
    }) => void;
    failedSendAck({ ok: false, error: { message: "Chat archived" } });
    await expect(failedSendPromise).resolves.toEqual({
      ok: false,
      error: "Chat archived",
    });

    // Reconnection lifecycle events
    act(() => {
      sock.trigger("disconnect");
    });
    expect(result.current.connectionStatus).toBe("disconnected");

    act(() => {
      sock.triggerManager("reconnect_attempt");
    });
    expect(result.current.connectionStatus).toBe("reconnecting");

    act(() => {
      sock.trigger("connect");
    });
    expect(onReconnect).toHaveBeenCalledTimes(1);

    const reconnectJoinAck = sock.emit.mock.calls
      .filter((call) => call[0] === "activity:join")[1]?.[2] as (res: {
      ok: boolean;
      error?: string;
    }) => void;
    act(() => {
      reconnectJoinAck({ ok: false, error: "Room access revoked" });
    });
    expect(result.current.connectionStatus).toBe("failed");
    expect(onError).toHaveBeenCalledWith("Room access revoked");

    act(() => {
      sock.trigger("connect_error");
    });
    expect(result.current.connectionStatus).toBe("failed");

    act(() => {
      sock.triggerManager("reconnect_failed");
    });
    expect(result.current.connectionStatus).toBe("failed");

    // Cleanup emits activity:leave and disconnects
    unmount();
    expect(sock.emit).toHaveBeenCalledWith("activity:leave", {
      issueId: "issue-chat-1",
    });
    expect(sock.disconnect).toHaveBeenCalledTimes(1);
  });

  it("does not initialize a socket when disabled or issueId is missing", () => {
    renderHook(() =>
      useCommunityChatSocket({
        issueId: undefined,
        enabled: true,
        onNewMessage: vi.fn(),
      })
    );
    renderHook(() =>
      useCommunityChatSocket({
        issueId: "issue-1",
        enabled: false,
        onNewMessage: vi.fn(),
      })
    );

    expect(mockedIo).not.toHaveBeenCalled();
  });
});
