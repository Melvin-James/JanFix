import React, { useState } from "react";
import { Send, Loader2 } from "lucide-react";

export interface ChatInputProps {
  disabled: boolean;
  archived?: boolean;
  onSend: (message: string) => Promise<boolean>;
}

const MAX_LENGTH = 2000;

export const ChatInput: React.FC<ChatInputProps> = ({
  disabled,
  archived = false,
  onSend,
}) => {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  const trimmed = text.trim();
  const isOverLimit = trimmed.length > MAX_LENGTH;
  const canSend = Boolean(trimmed) && !isOverLimit && !disabled && !sending;

  const handleSend = async () => {
    if (!canSend) return;
    setSending(true);
    const ok = await onSend(trimmed);
    setSending(false);
    if (ok) {
      setText("");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="border-t border-slate-200 bg-white px-4 py-3">
      <div className="flex items-end gap-2.5">
        <div className="flex-1 relative">
          <textarea
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled || sending}
            placeholder={
              archived
                ? "This activity is resolved. Chat is read-only — new messages cannot be sent."
                : disabled
                ? "Connecting to chat..."
                : "Type a message... (Enter to send, Shift+Enter for newline)"
            }
            className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-60 max-h-32 overflow-y-auto"
          />
          {text.length > 1800 && (
            <span
              className={`absolute bottom-1.5 right-3 text-[10px] font-medium ${
                isOverLimit ? "text-red-600" : "text-slate-400"
              }`}
            >
              {trimmed.length}/{MAX_LENGTH}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleSend}
          disabled={!canSend}
          aria-label="Send message"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs hover:bg-emerald-700 active:bg-emerald-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          {sending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </button>
      </div>
    </div>
  );
};
