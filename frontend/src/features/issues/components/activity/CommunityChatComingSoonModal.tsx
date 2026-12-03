import React from "react";
import { MessageSquare, Sparkles, X, Clock } from "lucide-react";

export interface CommunityChatComingSoonModalProps {
  isOpen: boolean;
  onClose: () => void;
  activityTitle: string;
}

export const CommunityChatComingSoonModal: React.FC<CommunityChatComingSoonModalProps> = ({
  isOpen,
  onClose,
  activityTitle,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="chat-placeholder-title"
    >
      <div
        className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-100 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-gradient-to-r from-blue-50/70 to-indigo-50/50">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div>
              <h2 id="chat-placeholder-title" className="text-base font-bold text-slate-900">
                Community Activity Chat
              </h2>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 bg-blue-100/70 rounded-full px-2 py-0.5">
                <Sparkles className="h-3 w-3" /> Coming Soon
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/80 hover:text-slate-600 transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-3.5">
            <p className="text-xs text-slate-600">Activity</p>
            <p className="text-sm font-semibold text-slate-900 mt-0.5">{activityTitle}</p>
          </div>

          <div className="space-y-2 text-sm text-slate-600 leading-relaxed">
            <p>
              The community real-time messaging space is currently in development and will be activated before the scheduled execution date.
            </p>
            <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200/80 p-3 text-xs text-amber-900">
              <Clock className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <p>
                As a registered participant, you will automatically receive access to coordinate on-site tasks with the organizing NGO once chat opens.
              </p>
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
