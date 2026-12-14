import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { Calendar, X } from "lucide-react";
import type { Issue } from "../../../issues/types/issue";
import { ProviderWorkScheduleSection } from "./ProviderWorkScheduleSection";

interface ProviderExecutionModalProps {
  isOpen: boolean;
  issue: Issue;
  onClose: () => void;
  onIssueUpdated: (updated: Issue) => void;
}

export const ProviderExecutionModal: React.FC<ProviderExecutionModalProps> = ({
  isOpen,
  issue,
  onClose,
  onIssueUpdated,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="provider-execution-modal-title"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl bg-white shadow-xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Calendar className="h-4 w-4 text-emerald-600 shrink-0" />
            <h2
              id="provider-execution-modal-title"
              className="text-base font-semibold text-slate-900 truncate"
            >
              Execution Schedule &amp; Work Actions — {issue.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close execution modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto">
          <ProviderWorkScheduleSection
            issue={issue}
            onIssueUpdated={onIssueUpdated}
          />
        </div>
      </div>
    </div>,
    document.body
  );
};
