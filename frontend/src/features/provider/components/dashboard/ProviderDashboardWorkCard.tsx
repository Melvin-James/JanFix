import React from "react";
import { Link } from "react-router-dom";
import { Calendar, Clock, MapPin, AlertCircle } from "lucide-react";
import { StatusBadge } from "../../../../components/UI/StatusBadge";
import { formatDateOnly, formatScheduledDateTime, formatTimeRemaining } from "../../../../utils/date";
import type { ProviderDashboardWorkItem } from "../../types/providerDashboardTypes";

interface ProviderDashboardWorkCardProps {
  item: ProviderDashboardWorkItem;
  serverNowMs: number;
  highlightTone?: "amber" | "red" | "neutral";
  showRoadmap?: boolean;
  actions?: React.ReactNode;
}

export const ProviderDashboardWorkCard: React.FC<ProviderDashboardWorkCardProps> = ({
  item,
  serverNowMs,
  highlightTone = "neutral",
  showRoadmap = false,
  actions,
}) => {
  const activeSchedule = item.executionDetails?.activeSchedule;
  const activeRoadmap = activeSchedule?.executionRoadmap ?? item.selectedProposal?.executionRoadmap ?? [];
  const locationText =
    item.location?.city || item.location?.address || "Location available on issue";

  const borderClass =
    highlightTone === "red"
      ? "border-red-200 bg-red-50/20"
      : highlightTone === "amber"
      ? "border-amber-200 bg-amber-50/20"
      : "border-slate-200 bg-white";

  const startCountdown = item.scheduledStartAt
    ? formatTimeRemaining(item.scheduledStartAt, serverNowMs)
    : null;

  return (
    <article
      className={`rounded-xl border ${borderClass} p-4 shadow-2xs transition-colors`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={item.status} />
            {item.executionDetails?.executionStatus && (
              <StatusBadge status={item.executionDetails.executionStatus} />
            )}
            {activeSchedule && (activeSchedule.version ?? 1) > 1 && (
              <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                Active Schedule v{activeSchedule.version}
              </span>
            )}
            {item.hasOverdueStart &&
              item.executionDetails?.executionStatus !== "DELAYED" && (
                <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                  Start overdue — confirmation needed
                </span>
              )}
          </div>

          <div>
            <Link
              to={`/provider/issues/${item.id}`}
              className="text-sm font-semibold text-slate-900 hover:text-blue-600 hover:underline"
            >
              {item.title}
            </Link>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5 text-slate-400" aria-hidden="true" />
                {locationText}
              </span>
              {item.categoryName && (
                <span className="inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                  {item.categoryName}
                </span>
              )}
            </div>
          </div>

          {activeSchedule ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 border border-slate-100">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Calendar className="size-3.5 text-emerald-600" aria-hidden="true" />
                Active schedule:{" "}
                {formatDateOnly(activeSchedule.scheduledDate || activeSchedule.dateKey)}{" "}
                ({activeSchedule.timeOfDay} –{" "}
                {activeSchedule.completionTimeOfDay || activeSchedule.timeOfDay} IST)
              </span>
              {item.scheduledCompletionAt && (
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <Clock className="size-3.5 text-slate-400" aria-hidden="true" />
                  Completion end: {formatScheduledDateTime(item.scheduledCompletionAt)}
                </span>
              )}
              {startCountdown &&
                !item.executionDetails?.actualStartedAt &&
                (item.executionDetails?.executionStatus === "UPCOMING" ||
                  item.executionDetails?.executionStatus === "RESCHEDULED") && (
                  <span
                    className={`font-medium ${
                      startCountdown.isPast ? "text-amber-700" : "text-blue-700"
                    }`}
                  >
                    {startCountdown.label}
                  </span>
                )}
            </div>
          ) : item.executionDetails?.expectedStartDate ? (
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 border border-slate-100">
              Expected start date:{" "}
              <strong>{formatDateOnly(item.executionDetails.expectedStartDate)}</strong>
            </div>
          ) : null}

          {item.executionDetails?.completionStatus === "REJECTED" &&
            item.executionDetails.completionRejectionReason && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 text-xs text-red-800">
                <AlertCircle className="size-3.5 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
                <span>
                  Previous completion review note:{" "}
                  {item.executionDetails.completionRejectionReason}
                </span>
              </div>
            )}

          {item.executionDetails?.activePostponementRequest?.status === "PENDING" && (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-800">
              Postponement requested on{" "}
              {formatScheduledDateTime(
                item.executionDetails.activePostponementRequest.requestedAt
              )}{" "}
              • Awaiting admin decision.
            </div>
          )}

          {item.permissionReview?.status === "REJECTED" &&
            item.permissionReview.rejectionReason && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                NOC revision requested: {item.permissionReview.rejectionReason}
              </div>
            )}

          {showRoadmap && activeRoadmap.length > 0 && (
            <div className="pt-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Active Execution Roadmap
              </p>
              <ul className="space-y-1">
                {activeRoadmap.slice(0, 3).map((step, idx) => (
                  <li
                    key={step.id || `${step.heading}-${idx}`}
                    className="flex items-center justify-between text-xs text-slate-600"
                  >
                    <span className="truncate">
                      {idx + 1}. {step.heading}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-slate-500 ml-2">
                      {step.startTime}–{step.endTime} IST
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 sm:flex-col sm:items-end">
          {actions}
        </div>
      </div>
    </article>
  );
};
