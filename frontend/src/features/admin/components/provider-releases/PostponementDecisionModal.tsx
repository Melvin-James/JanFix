import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, Loader2, X, XCircle } from "lucide-react";

interface PostponementDecisionModalProps {
  isOpen: boolean;
  issueTitle: string;
  decision: "APPROVE" | "REJECT";
  isSubmitting: boolean;
  errorMessage?: string;
  onConfirm: (decisionMessage: string) => void;
  onClose: () => void;
}

export const PostponementDecisionModal: React.FC<
  PostponementDecisionModalProps
> = ({
  isOpen,
  issueTitle,
  decision,
  isSubmitting,
  errorMessage,
  onConfirm,
  onClose,
}) => {
  const [decisionMessage, setDecisionMessage] = useState("");
  const [validationError, setValidationError] = useState("");

  useEffect(() => {
    if (isOpen) {
      setDecisionMessage("");
      setValidationError("");
    }
  }, [isOpen, decision, issueTitle]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const isApprove = decision === "APPROVE";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = decisionMessage.trim();
    if (!trimmed) {
      setValidationError("An explanatory decision message is required.");
      return;
    }
    if (trimmed.length < 5) {
      setValidationError("Decision message must be at least 5 characters.");
      return;
    }
    if (trimmed.length > 1000) {
      setValidationError("Decision message cannot exceed 1000 characters.");
      return;
    }
    setValidationError("");
    onConfirm(trimmed);
  };

  const displayError = validationError || errorMessage;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="postponement-decision-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-white shadow-xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/70">
          <div className="flex items-center gap-2 min-w-0">
            {isApprove ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 text-red-600 shrink-0" />
            )}
            <h2
              id="postponement-decision-title"
              className="text-base font-semibold text-slate-900 truncate"
            >
              {isApprove
                ? "Approve Work Postponement"
                : "Reject Work Postponement"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-600 disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4" noValidate>
          <p className="text-xs text-slate-600 leading-relaxed">
            {isApprove
              ? `Approving the postponement request for "${issueTitle}" will notify the provider and relevant issue users and allow the provider to submit a replacement schedule.`
              : `Rejecting the postponement request for "${issueTitle}" will preserve the current active schedule and notify the provider.`}
          </p>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="postponement-decision-message"
                className="block text-sm font-medium text-slate-700"
              >
                Decision Message <span className="text-red-500">*</span>
              </label>
              <span className="text-xs text-slate-400">
                {decisionMessage.length} / 1000
              </span>
            </div>
            <textarea
              id="postponement-decision-message"
              rows={4}
              value={decisionMessage}
              onChange={(e) => {
                setDecisionMessage(e.target.value);
                if (validationError) setValidationError("");
              }}
              disabled={isSubmitting}
              placeholder={
                isApprove
                  ? "Provide approval notes / guidance for rescheduling..."
                  : "Explain why the postponement request is being rejected..."
              }
              className={`w-full rounded-md border px-3 py-2 text-sm outline-none ${
                displayError
                  ? "border-red-400 focus:border-red-500"
                  : "border-slate-300 focus:border-blue-500"
              }`}
            />
            {displayError && (
              <div className="mt-2 flex items-start gap-1.5 text-xs text-red-600">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{displayError}</span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer ${
                isApprove
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : "bg-red-600 hover:bg-red-700"
              }`}
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>
                {isSubmitting
                  ? "Submitting..."
                  : isApprove
                  ? "Confirm Approval"
                  : "Confirm Rejection"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
