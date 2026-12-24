import { useEffect, useRef, useState, useCallback } from "react";
import { io, type Socket } from "socket.io-client";
import type {
  CommunityChatMessage,
  SocketConnectionStatus,
} from "../types/chat";

const DEFAULT_SOCKET_BASE_URL = "http://localhost:5000";

/**
 * Resolves the Socket.IO server origin from `VITE_API_BASE_URL`, supporting both
 * absolute URLs (local dev) and relative paths like `/api/v1` (same-origin prod).
 */
export const getSocketBaseUrl = (): string => {
  const apiUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (!apiUrl) return DEFAULT_SOCKET_BASE_URL;

  try {
    const base =
      typeof window !== "undefined" &&
      window.location?.origin &&
      window.location.origin !== "null"
        ? window.location.origin
        : DEFAULT_SOCKET_BASE_URL;
    const parsed = new URL(apiUrl, base);
    if (!parsed.origin || parsed.origin === "null") {
      return DEFAULT_SOCKET_BASE_URL;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_SOCKET_BASE_URL;
  }
};

export interface UseCommunityChatSocketOptions {
  issueId: string | undefined;
  enabled: boolean;
  onNewMessage: (message: CommunityChatMessage) => void;
  onReconnect?: () => void;
  onError?: (errorMessage: string) => void;
}

export function useCommunityChatSocket({
  issueId,
  enabled,
  onNewMessage,
  onReconnect,
  onError,
}: UseCommunityChatSocketOptions) {
  const [connectionStatus, setConnectionStatus] =
    useState<SocketConnectionStatus>("disconnected");
  const socketRef = useRef<Socket | null>(null);
  const hasConnectedOnceRef = useRef(false);

  const onNewMessageRef = useRef(onNewMessage);
  const onReconnectRef = useRef(onReconnect);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onNewMessageRef.current = onNewMessage;
  }, [onNewMessage]);

  useEffect(() => {
    onReconnectRef.current = onReconnect;
  }, [onReconnect]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    if (!enabled || !issueId) {
      return;
    }

    setConnectionStatus("connecting");
    const socket = io(getSocketBaseUrl(), {
      withCredentials: true,
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
    });

    socketRef.current = socket;

    const joinRoom = () => {
      socket.emit(
        "activity:join",
        { issueId },
        (res: { ok: boolean; error?: string }) => {
          if (!res?.ok) {
            setConnectionStatus("failed");
            onErrorRef.current?.(res?.error || "Unable to join activity chat");
          } else {
            setConnectionStatus("connected");
          }
        }
      );
    };

    socket.on("connect", () => {
      joinRoom();
      if (hasConnectedOnceRef.current) {
        onReconnectRef.current?.();
      }
      hasConnectedOnceRef.current = true;
    });

    socket.on("disconnect", () => {
      setConnectionStatus("disconnected");
    });

    socket.io.on("reconnect_attempt", () => {
      setConnectionStatus("reconnecting");
    });

    socket.io.on("reconnect_failed", () => {
      setConnectionStatus("failed");
    });

    socket.on("connect_error", () => {
      setConnectionStatus("failed");
    });

    socket.on("message:new", (msg: CommunityChatMessage) => {
      onNewMessageRef.current(msg);
    });

    socket.on("message:error", (err: { message?: string }) => {
      if (err?.message) {
        onErrorRef.current?.(err.message);
      }
    });

    return () => {
      socket.emit("activity:leave", { issueId });
      socket.disconnect();
      socketRef.current = null;
      hasConnectedOnceRef.current = false;
    };
  }, [issueId, enabled]);

  const sendMessage = useCallback(
    (message: string, clientMessageId: string): Promise<{ ok: boolean; error?: string }> => {
      return new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket || !socket.connected || !issueId) {
          resolve({ ok: false, error: "Not connected to chat server" });
          return;
        }

        socket.emit(
          "message:send",
          { issueId, message, clientMessageId },
          (res: {
            ok: boolean;
            error?: { message?: string };
          }) => {
            if (res?.ok) {
              resolve({ ok: true });
            } else {
              resolve({
                ok: false,
                error: res?.error?.message || "Failed to send message",
              });
            }
          }
        );
      });
    },
    [issueId]
  );

  return {
    connectionStatus,
    sendMessage,
  };
}
