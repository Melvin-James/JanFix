import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Loader2,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import FormError from "../../../../components/UI/FormError";
import { MultiImageUpload } from "../../../../components/UI/MultiImageUpload";
import type { UploadedFile } from "../../../../types/uploadedFile";
import type { Issue } from "../../../issues/types/issue";
import { providerExecutionService } from "../../services/providerExecutionService";
import {
  completionSubmissionSchema,
  type CompletionSubmissionFormData,
} from "../../validations/workSchedulingSchema";
import {
  formatScheduledDateTime,
  resolveScheduledCompletionMs,
} from "../../../../utils/date";

interface UpdateCompletionModalProps {
  isOpen: boolean;
  issue: Issue;
  onClose: () => void;
  onSuccess: (updatedIssue: Issue) => void;
}

export const UpdateCompletionModal: React.FC<UpdateCompletionModalProps> = ({
  isOpen,
  issue,
  onClose,
  onSuccess,
}) => {
  const [proofPhotos, setProofPhotos] = useState<UploadedFile[]>([]);
  const [proofError, setProofError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CompletionSubmissionFormData>({
    resolver: zodResolver(completionSubmissionSchema),
    defaultValues: {
      description: "",
    },
  });

  useEffect(() => {
    if (isOpen) {
      reset({ description: "" });
      setProofPhotos([]);
      setProofError(null);
      setServerError(null);
    }
  }, [isOpen, issue.id, reset]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const exec = issue.executionDetails;
  const activeSchedule = exec?.activeSchedule;
  const roadmap =
    activeSchedule?.executionRoadmap && activeSchedule.executionRoadmap.length > 0
      ? activeSchedule.executionRoadmap
      : issue.selectedProposal?.executionRoadmap ?? [];
  const scheduledCompletionMs = resolveScheduledCompletionMs(issue);

  const onSubmit = async (data: CompletionSubmissionFormData) => {
    if (isSubmitting) return;
    setServerError(null);
    if (proofPhotos.length === 0) {
      setProofError("At least one completion proof photo is required.");
      return;
    }

    try {
      const updated = await providerExecutionService.submitCompletionProof(issue.id, {
        proofs: proofPhotos,
        description: data.description?.trim() || undefined,
      });
      toast.success("Completion proof submitted for admin verification.");
      onSuccess(updated);
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to submit completion proof.";
      setServerError(msg);
      toast.error(msg);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-completion-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl bg-white shadow-xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <h2
              id="update-completion-title"
              className="text-base font-semibold text-slate-900 truncate"
            >
              Update Work Completion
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

        <form
          onSubmit={handleSubmit(onSubmit)}
          className="p-6 space-y-5 overflow-y-auto"
          noValidate
        >
          <p className="text-xs text-slate-600 leading-relaxed">
            Submit completion proof and final remarks for{" "}
            <strong className="text-slate-900">{issue.title}</strong>.{" "}
            {issue.fundingSnapshot?.fundingType === "COMMUNITY_FUNDING"
              ? "Admin approval will mark the issue RESOLVED and credit your final completion release."
              : "Admin approval will mark the issue RESOLVED."}
          </p>

          {exec?.completionStatus === "REJECTED" && exec.completionRejectionReason && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <strong>Previous completion rejected:</strong>{" "}
              {exec.completionRejectionReason}
            </div>
          )}

          {/* Active Schedule Review Summary */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-2.5 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <Calendar className="h-3.5 w-3.5 text-emerald-600" />
              <span>Active Execution Schedule Summary</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {activeSchedule?.scheduledStartAt && (
                <div>
                  <span className="text-slate-500">Scheduled Start: </span>
                  <strong className="text-slate-900">
                    {formatScheduledDateTime(
                      activeSchedule.scheduledStartAt,
                      activeSchedule.timezone
                    )}
                  </strong>
                </div>
              )}
              {scheduledCompletionMs !== null && (
                <div>
                  <span className="text-slate-500">Scheduled Completion: </span>
                  <strong className="text-slate-900">
                    {formatScheduledDateTime(
                      new Date(scheduledCompletionMs).toISOString(),
                      activeSchedule?.timezone
                    )}
                  </strong>
                </div>
              )}
            </div>
            {roadmap.length > 0 && (
              <div className="pt-1 border-t border-slate-200/70">
                <p className="text-[11px] font-medium text-slate-500 mb-1">
                  Execution Roadmap ({roadmap.length} activit
                  {roadmap.length === 1 ? "y" : "ies"}):
                </p>
                <ul className="space-y-1">
                  {[...roadmap]
                    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
                    .map((item, idx) => (
                      <li
                        key={item.id || `${item.heading}-${idx}`}
                        className="flex items-center justify-between gap-2 text-[11px] text-slate-700"
                      >
                        <span className="truncate font-medium">
                          {idx + 1}. {item.heading}
                        </span>
                        <span className="text-slate-500 font-mono shrink-0">
                          {item.startTime} - {item.endTime}
                        </span>
                      </li>
                    ))}
                </ul>
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="completion-description"
              className="block text-sm font-medium text-slate-700"
            >
              Completion Remarks / Summary
            </label>
            <textarea
              id="completion-description"
              rows={3}
              disabled={isSubmitting}
              placeholder="Summarize the completed work, site cleanup, and verification notes for admin review..."
              {...register("description", {
                onChange: () => {
                  if (serverError) setServerError(null);
                },
              })}
              className={`mt-1.5 w-full rounded-md border px-3 py-2 text-sm outline-none ${
                errors.description
                  ? "border-red-400 focus:border-red-500"
                  : "border-slate-300 focus:border-emerald-500"
              }`}
            />
            <FormError message={errors.description?.message} />
          </div>

          <div>
            <MultiImageUpload
              label="Completion Proof Photos *"
              description="Upload clear photos showing the completed civic work for admin verification."
              folder="issues/completion-images"
              value={proofPhotos}
              onChange={(files) => {
                setProofPhotos(files);
                if (files.length > 0) setProofError(null);
              }}
              maxPhotos={5}
            />
            {proofError && <FormError message={proofError} />}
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
              disabled={proofPhotos.length === 0 || isSubmitting}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>
                {isSubmitting
                  ? "Submitting..."
                  : exec?.completionStatus === "REJECTED"
                  ? "Resubmit Completion"
                  : "Submit Completion for Review"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
