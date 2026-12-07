import React, { useEffect, useRef, useLayoutEffect } from "react";
import { Loader2, MessageSquare } from "lucide-react";
import type { CommunityChatMessage } from "../types/chat";

export interface ChatMessageListProps {
  messages: CommunityChatMessage[];
  currentUserId: string;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}

function formatMessageTime(isoDate: string): string {
  try {
    return new Date(isoDate).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export const ChatMessageList: React.FC<ChatMessageListProps> = ({
  messages,
  currentUserId,
  hasMore,
  loadingMore,
  onLoadMore,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const prevScrollHeightRef = useRef<number>(0);
  const isPrependingRef = useRef<boolean>(false);
  const isNearBottomRef = useRef<boolean>(true);
  const prevMessageCountRef = useRef<number>(0);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;

    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 120;

    if (el.scrollTop < 60 && hasMore && !loadingMore) {
      prevScrollHeightRef.current = el.scrollHeight;
      isPrependingRef.current = true;
      onLoadMore();
    }
  };

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (isPrependingRef.current) {
      const newScrollHeight = el.scrollHeight;
      el.scrollTop = newScrollHeight - prevScrollHeightRef.current;
      isPrependingRef.current = false;
    } else if (
      messages.length > prevMessageCountRef.current &&
      isNearBottomRef.current
    ) {
      el.scrollTop = el.scrollHeight;
    }

    prevMessageCountRef.current = messages.length;
  }, [messages]);

  useEffect(() => {
    const el = containerRef.current;
    if (el && messages.length > 0 && prevMessageCountRef.current === 0) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length]);

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-slate-50/70"
    >
      {hasMore && (
        <div className="flex justify-center py-2">
          <button
            type="button"
            onClick={() => {
              const el = containerRef.current;
              if (el) {
                prevScrollHeightRef.current = el.scrollHeight;
                isPrependingRef.current = true;
              }
              onLoadMore();
            }}
            disabled={loadingMore}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 shadow-2xs disabled:opacity-50 cursor-pointer"
          >
            {loadingMore ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Loading older messages...</span>
              </>
            ) : (
              <span>Load older messages</span>
            )}
          </button>
        </div>
      )}

      {messages.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-full text-center py-12 px-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 mb-3">
            <MessageSquare className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold text-slate-800">
            No messages yet
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-xs">
            Start the conversation with fellow volunteers participating in this community activity.
          </p>
        </div>
      ) : (
        messages.map((msg) => {
          const isOwn = msg.senderId === currentUserId;
          if (msg.messageType === "SYSTEM") {
            return (
              <div key={msg.id} className="flex justify-center my-2">
                <span className="rounded-full bg-slate-200/70 px-3 py-1 text-[11px] font-medium text-slate-600">
                  {msg.message}
                </span>
              </div>
            );
          }

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isOwn ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[82%] sm:max-w-[72%] rounded-2xl px-4 py-2.5 shadow-2xs ${
                  isOwn
                    ? "bg-emerald-600 text-white rounded-br-sm"
                    : "bg-white border border-slate-200 text-slate-800 rounded-bl-sm"
                }`}
              >
                {!isOwn && (
                  <p className="text-[11px] font-bold text-emerald-700 mb-0.5">
                    {msg.senderName}
                  </p>
                )}
                <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                  {msg.message}
                </p>
                <p
                  className={`text-[10px] mt-1 text-right ${
                    isOwn ? "text-emerald-100" : "text-slate-400"
                  }`}
                >
                  {formatMessageTime(msg.createdAt)}
                </p>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
};
