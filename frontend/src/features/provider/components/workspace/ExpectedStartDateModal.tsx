import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Calendar, Loader2, X, AlertCircle } from "lucide-react";
import toast from "react-hot-toast";
import FormError from "../../../../components/UI/FormError";
import type { Issue } from "../../../issues/types/issue";
import { providerExecutionService } from "../../services/providerExecutionService";
import {
  expectedStartDateSchema,
  type ExpectedStartDateFormData,
} from "../../validations/expectedStartDateSchema";
import {
  getTodayDateInputValue,
  toDateInputValue,
} from "../../../../utils/date";

interface ExpectedStartDateModalProps {
  isOpen: boolean;
  issueId: string;
  issueTitle: string;
  initialDate?: string | null;
  fundingType?: "COMMUNITY_FUNDING" | "NGO_OWN_FUNDING";
  onClose: () => void;
  onSuccess: (updatedIssue: Issue) => void;
}

export const ExpectedStartDateModal: React.FC<ExpectedStartDateModalProps> = ({
  isOpen,
  issueId,
  issueTitle,
  initialDate,
  fundingType = "COMMUNITY_FUNDING",
  onClose,
  onSuccess,
}) => {
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ExpectedStartDateFormData>({
    resolver: zodResolver(expectedStartDateSchema),
    defaultValues: {
      expectedStartDate: toDateInputValue(initialDate),
    },
  });

  useEffect(() => {
    if (isOpen) {
      reset({
        expectedStartDate: toDateInputValue(initialDate),
      });
      setServerError(null);
    }
  }, [isOpen, initialDate, issueId, reset]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const minDate = getTodayDateInputValue();

  const onSubmit = async (data: ExpectedStartDateFormData) => {
    if (isSubmitting) return;
    setServerError(null);
    try {
      const updatedIssue = await providerExecutionService.submitExpectedStartDate(
        issueId,
        data.expectedStartDate
      );
      toast.success(
        initialDate
          ? "Expected work-start date updated."
          : "Expected work-start date submitted."
      );
      onSuccess(updatedIssue);
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to save expected start date. Please try again.";
      setServerError(msg);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expected-start-date-modal-title"
    >
      <div className="w-full max-w-md rounded-xl bg-white shadow-xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/70">
          <div className="flex items-center gap-2 min-w-0">
            <Calendar className="h-4 w-4 text-emerald-600 shrink-0" />
            <h2
              id="expected-start-date-modal-title"
              className="text-base font-semibold text-slate-900 truncate"
            >
              Submit Expected Work Start Date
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
          <p className="text-xs text-slate-600 leading-relaxed">
            {fundingType === "NGO_OWN_FUNDING" ? (
              <>
                Set the expected work-start date for{" "}
                <strong className="text-slate-900">{issueTitle}</strong>. This
                activates your project schedule from the selected proposal
                roadmap and notifies administrators and participants.
              </>
            ) : (
              <>
                Set the expected work-start date for{" "}
                <strong className="text-slate-900">{issueTitle}</strong>.
                Administrators will be notified that this project is ready for
                operational support release.
              </>
            )}
          </p>

          <div>
            <label
              htmlFor="expectedStartDate"
              className="block text-sm font-medium text-slate-700"
            >
              Expected Start Date <span className="text-red-500">*</span>
            </label>
            <input
              id="expectedStartDate"
              type="date"
              min={minDate}
              disabled={isSubmitting}
              {...register("expectedStartDate", {
                onChange: () => {
                  if (serverError) setServerError(null);
                },
              })}
              className={`mt-2 w-full rounded-md border px-3 py-2 text-sm outline-none transition-colors ${
                errors.expectedStartDate
                  ? "border-red-400 focus:border-red-500 focus:ring-1 focus:ring-red-500"
                  : "border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              }`}
            />
            <FormError message={errors.expectedStartDate?.message} />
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
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{isSubmitting ? "Submitting..." : "Submit Date"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
