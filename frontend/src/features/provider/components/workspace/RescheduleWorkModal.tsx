import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, Calendar, Loader2, X } from "lucide-react";
import toast from "react-hot-toast";
import FormError from "../../../../components/UI/FormError";
import type { Issue, WorkScheduleRoadmapItem } from "../../../issues/types/issue";
import { providerExecutionService } from "../../services/providerExecutionService";
import { ExecutionRoadmapSection } from "../proposals/ExecutionRoadmapSection";
import {
  rescheduleWorkSchema,
  type RescheduleWorkFormData,
} from "../../validations/workSchedulingSchema";
import { getTodayDateInputValue } from "../../../../utils/date";

interface RescheduleWorkModalProps {
  isOpen: boolean;
  issueId: string;
  issueTitle: string;
  initialRoadmap?: WorkScheduleRoadmapItem[];
  onClose: () => void;
  onSuccess: (updatedIssue: Issue) => void;
}

function toRoadmapFormDefaults(items?: WorkScheduleRoadmapItem[]) {
  if (!items || items.length === 0) return [];
  return [...items]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((item) => ({
      heading: item.heading,
      description: item.description,
      startTime: item.startTime,
      endTime: item.endTime,
    }));
}

export const RescheduleWorkModal: React.FC<RescheduleWorkModalProps> = ({
  isOpen,
  issueId,
  issueTitle,
  initialRoadmap,
  onClose,
  onSuccess,
}) => {
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RescheduleWorkFormData>({
    resolver: zodResolver(rescheduleWorkSchema),
    defaultValues: {
      scheduledDate: getTodayDateInputValue(),
      executionRoadmap: toRoadmapFormDefaults(initialRoadmap),
    },
  });

  useEffect(() => {
    if (isOpen) {
      reset({
        scheduledDate: getTodayDateInputValue(),
        executionRoadmap: toRoadmapFormDefaults(initialRoadmap),
      });
      setServerError(null);
    }
  }, [isOpen, issueId, initialRoadmap, reset]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const minDate = getTodayDateInputValue();

  const onSubmit = async (data: RescheduleWorkFormData) => {
    if (isSubmitting) return;
    setServerError(null);
    try {
      const updated = await providerExecutionService.rescheduleWork(issueId, {
        scheduledDate: data.scheduledDate,
        executionRoadmap: data.executionRoadmap.map((item, idx) => ({
          heading: item.heading,
          description: item.description,
          startTime: item.startTime,
          endTime: item.endTime,
          order: idx,
        })),
      });
      toast.success("Replacement execution roadmap confirmed.");
      onSuccess(updated);
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to submit replacement schedule.";
      setServerError(msg);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reschedule-work-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl bg-white shadow-xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Calendar className="h-4 w-4 text-indigo-600 shrink-0" />
            <h2
              id="reschedule-work-title"
              className="text-base font-semibold text-slate-900 truncate"
            >
              Submit Replacement Execution Schedule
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
            Update the scheduled work date and full execution roadmap (Asia/Kolkata) for{" "}
            <strong className="text-slate-900">{issueTitle}</strong>. The first activity&apos;s
            start time controls when work can begin, and the final activity&apos;s end time controls
            when completion can be submitted.
          </p>

          <div className="max-w-xs">
            <label
              htmlFor="reschedule-date"
              className="block text-sm font-medium text-slate-700"
            >
              Replacement Scheduled Date (IST) <span className="text-red-500">*</span>
            </label>
            <input
              id="reschedule-date"
              type="date"
              min={minDate}
              disabled={isSubmitting}
              {...register("scheduledDate", {
                onChange: () => {
                  if (serverError) setServerError(null);
                },
              })}
              className={`mt-1.5 w-full rounded-md border px-3 py-2 text-sm outline-none ${
                errors.scheduledDate
                  ? "border-red-400 focus:border-red-500"
                  : "border-slate-300 focus:border-blue-500"
              }`}
            />
            <FormError message={errors.scheduledDate?.message} />
          </div>

          <Controller
            name="executionRoadmap"
            control={control}
            render={({ field }) => (
              <ExecutionRoadmapSection
                items={field.value || []}
                onChange={(newItems) => {
                  field.onChange(newItems);
                  if (serverError) setServerError(null);
                }}
                error={errors.executionRoadmap?.message}
                isReadOnly={isSubmitting}
              />
            )}
          />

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
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{isSubmitting ? "Confirming..." : "Confirm Replacement Roadmap"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
