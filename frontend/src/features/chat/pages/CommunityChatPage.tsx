import React, { useEffect, useState, useCallback, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import {
  ArrowLeft,
  Archive,
  Users,
  ShieldCheck,
  Wifi,
  WifiOff,
  Loader2,
  Info,
  X,
  MessageSquare,
} from "lucide-react";
import toast from "react-hot-toast";
import MainLayout from "../../../layouts/MainLayout";
import { LoadingState } from "../../../components/UI/LoadingState";
import { ErrorState } from "../../../components/UI/ErrorState";
import {
  getCommunityChatRoom,
  getCommunityChatMessages,
} from "../services/chatService";
import type {
  ChatCursor,
  CommunityChatMessage,
  CommunityChatRoom,
  SocketConnectionStatus,
} from "../types/chat";
import { useCommunityChatSocket } from "../hooks/useCommunityChatSocket";
import { ChatMessageList } from "../components/ChatMessageList";
import { ChatInput } from "../components/ChatInput";
import { useAuthStore } from "../../../store/authStore";

function ConnectionBadge({ status }: { status: SocketConnectionStatus }) {
  switch (status) {
    case "connected":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
          <Wifi className="h-3 w-3" />
          <span>Connected</span>
        </span>
      );
    case "connecting":
    case "reconnecting":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
          <Loader2 className="h-3 w-3 animate-spin" />
          <span>{status === "connecting" ? "Connecting..." : "Reconnecting..."}</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 border border-red-200 px-2.5 py-0.5 text-[11px] font-semibold text-red-700">
          <WifiOff className="h-3 w-3" />
          <span>{status === "failed" ? "Connection Failed" : "Disconnected"}</span>
        </span>
      );
  }
}

export const CommunityChatPage: React.FC = () => {
  const { issueId } = useParams<{ issueId: string }>();
  const user = useAuthStore((state) => state.user);

  const [room, setRoom] = useState<CommunityChatRoom | null>(null);
  const [messages, setMessages] = useState<CommunityChatMessage[]>([]);
  const [nextCursor, setNextCursor] = useState<ChatCursor | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [mobileInfoOpen, setMobileInfoOpen] = useState(false);

  const messageIdsRef = useRef<Set<string>>(new Set());

  const mergeMessages = useCallback(
    (incoming: CommunityChatMessage[], prepend = false) => {
      setMessages((prev) => {
        const fresh = incoming.filter((m) => !messageIdsRef.current.has(m.id));
        if (fresh.length === 0) return prev;
        for (const m of fresh) {
          messageIdsRef.current.add(m.id);
        }
        return prepend ? [...fresh, ...prev] : [...prev, ...fresh];
      });
    },
    []
  );

  const loadInitialChat = useCallback(async () => {
    if (!issueId) {
      setError("Invalid community activity identifier.");
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError("");
      const roomRes = await getCommunityChatRoom(issueId);
      setRoom(roomRes.room);

      const msgRes = await getCommunityChatMessages(issueId, null, 30);
      messageIdsRef.current = new Set(msgRes.messages.map((m) => m.id));
      setMessages(msgRes.messages);
      setHasMore(msgRes.hasMore);
      setNextCursor(msgRes.nextCursor);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Unable to access this community activity chat.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [issueId]);

  useEffect(() => {
    loadInitialChat();
  }, [loadInitialChat]);

  const handleLoadMore = useCallback(async () => {
    if (!issueId || !hasMore || loadingMore || !nextCursor) return;
    try {
      setLoadingMore(true);
      const res = await getCommunityChatMessages(issueId, nextCursor, 30);
      mergeMessages(res.messages, true);
      setHasMore(res.hasMore);
      setNextCursor(res.nextCursor);
    } catch {
      toast.error("Failed to load older messages.");
    } finally {
      setLoadingMore(false);
    }
  }, [issueId, hasMore, loadingMore, nextCursor, mergeMessages]);

  const handleReconnect = useCallback(async () => {
    if (!issueId) return;
    try {
      const res = await getCommunityChatMessages(issueId, null, 30);
      mergeMessages(res.messages, false);
    } catch {
      // Ignore silent reconnect sync error
    }
  }, [issueId, mergeMessages]);

  const isArchived = room?.roomStatus === "ARCHIVED";

  const { connectionStatus, sendMessage } = useCommunityChatSocket({
    issueId,
    enabled: Boolean(room && !isArchived && !error),
    onNewMessage: useCallback(
      (msg: CommunityChatMessage) => {
        mergeMessages([msg], false);
      },
      [mergeMessages]
    ),
    onReconnect: handleReconnect,
    onError: useCallback((errMsg: string) => {
      toast.error(errMsg);
    }, []),
  });

  const handleSendMessage = async (text: string): Promise<boolean> => {
    const clientMessageId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    const res = await sendMessage(text, clientMessageId);
    if (!res.ok) {
      toast.error(res.error || "Failed to send message");
      return false;
    }
    return true;
  };

  if (loading) {
    return (
      <MainLayout>
        <div className="py-24">
          <LoadingState message="Connecting to community activity chat..." />
        </div>
      </MainLayout>
    );
  }

  if (error || !room) {
    return (
      <MainLayout>
        <div className="mx-auto max-w-2xl px-4 py-12">
          <div className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-xs space-y-4">
            <ErrorState message={error || "Chat room unavailable."} />
            <Link
              to={issueId ? `/issues/${issueId}` : "/community-activities"}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Activity</span>
            </Link>
          </div>
        </div>
      </MainLayout>
    );
  }

  const currentUserId = room.currentUserId || user?.id || "";

  return (
    <MainLayout>
      <div className="mx-auto max-w-7xl px-0 sm:px-6 lg:px-8 sm:py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 h-[calc(100vh-4rem)] sm:h-[calc(100vh-8rem)]">
          {/* Main Chat Column */}
          <div className="lg:col-span-8 xl:col-span-9 flex flex-col bg-white sm:rounded-2xl sm:border sm:border-slate-200 shadow-xs overflow-hidden h-full">
            {/* Chat Header */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 bg-white shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <Link
                  to={`/issues/${room.issueId}`}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors shrink-0"
                  aria-label="Back to activity details"
                >
                  <ArrowLeft className="h-5 w-5" />
                </Link>
                <div className="min-w-0">
                  <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                    {room.issueTitle}
                  </h1>
                  <div className="flex items-center gap-2 mt-0.5">
                    {isArchived ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                        <Archive className="h-3 w-3" />
                        <span>Archived • Read-only</span>
                      </span>
                    ) : (
                      <ConnectionBadge status={connectionStatus} />
                    )}
                    <span className="text-[11px] text-slate-500 hidden sm:inline">
                      • {room.participantCount} registered participants
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setMobileInfoOpen(true)}
                className="lg:hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                aria-label="Activity chat details"
              >
                <Info className="h-5 w-5" />
              </button>
            </div>

            {isArchived && (
              <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-900 shrink-0">
                <Archive className="h-4 w-4 text-amber-600 shrink-0" />
                <span>
                  This community activity has concluded. Chat history remains visible in read-only mode, and new messages are disabled.
                </span>
              </div>
            )}

            {/* Message History */}
            <ChatMessageList
              messages={messages}
              currentUserId={currentUserId}
              hasMore={hasMore}
              loadingMore={loadingMore}
              onLoadMore={handleLoadMore}
            />

            {/* Message Composer */}
            <ChatInput
              disabled={isArchived || connectionStatus !== "connected" || room.roomStatus !== "ACTIVE"}
              archived={isArchived}
              onSend={handleSendMessage}
            />
          </div>

          {/* Desktop Sidebar */}
          <aside className="hidden lg:flex lg:col-span-4 xl:col-span-3 flex-col gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <MessageSquare className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Participant Chat
                  </h2>
                  <p className="text-xs text-slate-500">Live coordination room</p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Registered Volunteers</span>
                  <span className="inline-flex items-center gap-1 font-bold text-slate-800">
                    <Users className="h-3.5 w-3.5 text-emerald-600" />
                    {room.participantCount}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Room Status</span>
                  <span
                    className={`font-semibold ${
                      isArchived ? "text-slate-600" : "text-emerald-700"
                    }`}
                  >
                    {isArchived ? "ARCHIVED (Read-only)" : room.roomStatus}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-emerald-100 bg-emerald-50/60 p-3 text-xs text-emerald-900">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  This is a private participant chat. Only citizens registered for this community activity can view or send messages.
                </p>
              </div>

              <Link
                to={`/issues/${room.issueId}`}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>View Activity Details</span>
              </Link>
            </div>
          </aside>
        </div>

        {/* Mobile Info Slide-Over */}
        {mobileInfoOpen && (
          <div
            className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs lg:hidden"
            onClick={() => setMobileInfoOpen(false)}
          >
            <div
              className="w-80 max-w-full bg-white h-full p-5 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-slate-900">
                  Activity Chat Info
                </h2>
                <button
                  type="button"
                  onClick={() => setMobileInfoOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="text-sm font-semibold text-slate-800">
                {room.issueTitle}
              </p>
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <Users className="h-4 w-4 text-emerald-600" />
                <span>{room.participantCount} registered participants</span>
              </div>
              <div className="flex items-start gap-2 rounded-xl border border-emerald-100 bg-emerald-50/60 p-3 text-xs text-emerald-900">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <p>
                  Private participant chat. Only registered volunteers for this activity can access this room.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </MainLayout>
  );
};

export default CommunityChatPage;
