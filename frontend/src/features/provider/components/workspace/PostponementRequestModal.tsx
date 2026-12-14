import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, CalendarClock, Loader2, X } from "lucide-react";
import toast from "react-hot-toast";
import FormError from "../../../../components/UI/FormError";
import FileUploadField from "../../../../components/UI/FileUploadField";
import type { UploadedFile } from "../../../../types/uploadedFile";
import type { Issue } from "../../../issues/types/issue";
import { providerExecutionService } from "../../services/providerExecutionService";
import {
  postponementRequestSchema,
  type PostponementRequestFormData,
} from "../../validations/workSchedulingSchema";
import { formatScheduledDateTime } from "../../../../utils/date";

interface PostponementRequestModalProps {
  isOpen: boolean;
  issueId: string;
  issueTitle: string;
  activeScheduledStartAt: string;
  timezone?: string;
  onClose: () => void;
  onSuccess: (updatedIssue: Issue) => void;
}

export const PostponementRequestModal: React.FC<PostponementRequestModalProps> = ({
  isOpen,
  issueId,
  issueTitle,
  activeScheduledStartAt,
  timezone,
  onClose,
  onSuccess,
}) => {
  const [proofDocument, setProofDocument] = useState<UploadedFile | undefined>(undefined);
  const [proofError, setProofError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PostponementRequestFormData>({
    resolver: zodResolver(postponementRequestSchema),
    defaultValues: { reason: "" },
  });

  useEffect(() => {
    if (isOpen) {
      reset({ reason: "" });
      setProofDocument(undefined);
      setProofError(null);
      setServerError(null);
    }
  }, [isOpen, issueId, reset]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const onSubmit = async (data: PostponementRequestFormData) => {
    if (isSubmitting) return;
    setServerError(null);

    if (!proofDocument) {
      setProofError("Supporting proof document is required.");
      return;
    }
    setProofError(null);

    try {
      const updated = await providerExecutionService.requestPostponement(issueId, {
        reason: data.reason.trim(),
        proofDocument,
        referencedScheduledStartAt: activeScheduledStartAt,
      });
      toast.success("Postponement request submitted for admin review.");
      onSuccess(updated);
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to submit postponement request.";
      setServerError(msg);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="postponement-request-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-white shadow-xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/70">
          <div className="flex items-center gap-2 min-w-0">
            <CalendarClock className="h-4 w-4 text-amber-600 shrink-0" />
            <h2
              id="postponement-request-title"
              className="text-base font-semibold text-slate-900 truncate"
            >
              Request Work Postponement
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

        <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-4" noValidate>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
            <p className="font-semibold text-slate-900">{issueTitle}</p>
            <p>
              Current active schedule:{" "}
              <strong className="text-slate-900">
                {formatScheduledDateTime(activeScheduledStartAt, timezone)}
              </strong>
            </p>
          </div>

          <div>
            <label
              htmlFor="postponement-reason"
              className="block text-sm font-medium text-slate-700"
            >
              Postponement Reason <span className="text-red-500">*</span>
            </label>
            <textarea
              id="postponement-reason"
              rows={4}
              disabled={isSubmitting}
              placeholder="Explain why work must be postponed (at least 10 characters)..."
              {...register("reason", {
                onChange: () => {
                  if (serverError) setServerError(null);
                },
              })}
              className={`mt-1.5 w-full rounded-md border px-3 py-2 text-sm outline-none transition-colors ${
                errors.reason
                  ? "border-red-400 focus:border-red-500 focus:ring-1 focus:ring-red-500"
                  : "border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              }`}
            />
            <FormError message={errors.reason?.message} />
          </div>

          <div>
            <FileUploadField
              label="Supporting Proof Document *"
              folder="issues/postponement-evidence"
              accept=".pdf,image/png,image/jpeg"
              value={proofDocument ?? null}
              onChange={(file) => {
                setProofDocument(file);
                if (file) setProofError(null);
                if (serverError) setServerError(null);
              }}
            />
            <FormError message={proofError ?? undefined} />
          </div>

          {serverError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
              <span>{serverError}</span>
            </div>
          )}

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
              className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{isSubmitting ? "Submitting..." : "Submit Request"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
