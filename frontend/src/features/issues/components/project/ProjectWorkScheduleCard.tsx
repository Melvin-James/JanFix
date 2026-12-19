import React from "react";
import { Calendar, Clock, CheckCircle2, AlertTriangle, History } from "lucide-react";
import { StatusBadge } from "../../../../components/UI/StatusBadge";
import type { Issue } from "../../types/issue";
import { formatScheduledDateTime } from "../../../../utils/date";

interface ProjectWorkScheduleCardProps {
  issue: Issue;
}

export const ProjectWorkScheduleCard: React.FC<ProjectWorkScheduleCardProps> = ({
  issue,
}) => {
  const exec = issue.executionDetails;
  const isResolved = issue.status === "RESOLVED" || issue.status === "COMPLETED";
  const execStatus = exec?.executionStatus;
  const activeSchedule = exec?.activeSchedule;
  const originalSchedule = exec?.originalSchedule;
  const history = exec?.scheduleHistory ?? [];

  if (!isResolved && !execStatus && !activeSchedule && !originalSchedule && history.length === 0) {
    return null;
  }

  const getPublicStatusSummary = () => {
    if (isResolved) {
      return {
        badge: "RESOLVED",
        title: "Work Completed & Resolved",
        message:
          "All planned work has been completed and verified by JanFix moderation.",
        tone: "border-emerald-200 bg-emerald-50/70 text-emerald-900",
      };
    }

    switch (execStatus) {
      case "UPCOMING":
        return activeSchedule?.scheduledStartAt
          ? {
              badge: "UPCOMING",
              title: "Scheduled Work Start",
              message: "Work is scheduled to begin on the displayed date and time.",
              tone: "border-blue-200 bg-blue-50/70 text-blue-900",
            }
          : {
              badge: "UPCOMING",
              title: "Execution Planned",
              message:
                "Authority permission approved. The provider will confirm the scheduled start date shortly.",
              tone: "border-blue-200 bg-blue-50/70 text-blue-900",
            };
      case "POSTPONEMENT_REQUESTED":
        return {
          badge: "POSTPONEMENT_REQUESTED",
          title: "Schedule Review Pending",
          message:
            "The provider has requested a schedule change. The request is awaiting review.",
          tone: "border-amber-200 bg-amber-50/70 text-amber-900",
        };
      case "POSTPONED":
        return {
          badge: "POSTPONED",
          title: "Work Postponed",
          message:
            "The scheduled work has been postponed. A new date and time will be announced soon.",
          tone: "border-purple-200 bg-purple-50/70 text-purple-900",
        };
      case "RESCHEDULED":
        return {
          badge: "RESCHEDULED",
          title: "Confirmed Replacement Schedule",
          message:
            "A new schedule has been confirmed. Work is set to begin on the updated date and time below.",
          tone: "border-indigo-200 bg-indigo-50/70 text-indigo-900",
        };
      case "ONGOING":
        return {
          badge: "ONGOING",
          title: "Work In Progress",
          message: "Work has started.",
          tone: "border-emerald-200 bg-emerald-50/70 text-emerald-900",
        };
      case "DELAYED":
        return {
          badge: "DELAYED",
          title: "Start Delayed",
          message:
            "The scheduled start has been delayed. An update will be shared as soon as work begins.",
          tone: "border-red-200 bg-red-50/70 text-red-900",
        };
      default:
        return null;
    }
  };

  const summary = getPublicStatusSummary();
  if (!summary) return null;

  const showActiveScheduleTime =
    !isResolved && execStatus !== "POSTPONED" && Boolean(activeSchedule?.scheduledStartAt);

  const hasChangedSchedule =
    Boolean(originalSchedule?.scheduledStartAt) &&
    Boolean(activeSchedule?.scheduledStartAt) &&
    originalSchedule!.scheduledStartAt !== activeSchedule!.scheduledStartAt;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <Calendar className="h-5 w-5 text-blue-600" />
          <h2 className="text-base sm:text-lg font-semibold text-slate-900">
            Work Schedule &amp; Execution Status
          </h2>
        </div>
        <StatusBadge status={summary.badge} />
      </div>

      <div className={`rounded-lg border p-4 space-y-1.5 ${summary.tone}`}>
        <div className="flex items-center gap-2 font-semibold text-sm">
          {isResolved || execStatus === "ONGOING" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : execStatus === "DELAYED" ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <Clock className="h-4 w-4 shrink-0" />
          )}
          <span>{summary.title}</span>
        </div>
        <p className="text-xs sm:text-sm leading-relaxed">{summary.message}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        {showActiveScheduleTime && activeSchedule && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <p className="text-slate-500 font-medium">
              {execStatus === "RESCHEDULED"
                ? "Confirmed New Start Date & Time"
                : "Expected Start Date & Time"}
            </p>
            <p className="mt-1 text-sm font-bold text-slate-900">
              {formatScheduledDateTime(
                activeSchedule.scheduledStartAt,
                activeSchedule.timezone
              )}
            </p>
          </div>
        )}

        {showActiveScheduleTime && activeSchedule?.scheduledCompletionAt && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <p className="text-slate-500 font-medium">Expected Completion Time</p>
            <p className="mt-1 text-sm font-bold text-slate-900">
              {formatScheduledDateTime(
                activeSchedule.scheduledCompletionAt,
                activeSchedule.timezone
              )}
            </p>
          </div>
        )}

        {exec?.actualStartedAt && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3.5">
            <p className="text-emerald-700 font-medium">Actual Work Start</p>
            <p className="mt-1 text-sm font-bold text-emerald-900">
              {formatScheduledDateTime(exec.actualStartedAt)}
            </p>
          </div>
        )}

        {(hasChangedSchedule || (execStatus === "POSTPONED" && originalSchedule)) &&
          originalSchedule && (
            <div className="rounded-lg border border-slate-200 bg-white p-3.5">
              <p className="text-slate-500 font-medium">Original Proposal Schedule</p>
              <p className="mt-1 text-sm font-semibold text-slate-700">
                {formatScheduledDateTime(
                  originalSchedule.scheduledStartAt,
                  originalSchedule.timezone
                )}
              </p>
            </div>
          )}
      </div>

      {!isResolved &&
        execStatus !== "POSTPONED" &&
        activeSchedule?.executionRoadmap &&
        activeSchedule.executionRoadmap.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-700">
              Confirmed Work Schedule Roadmap
            </p>
            <ul className="space-y-1.5">
              {[...activeSchedule.executionRoadmap]
                .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
                .map((step, idx) => (
                  <li
                    key={step.id || `${step.heading}-${idx}`}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 rounded-md bg-slate-50 px-3 py-2 text-xs border border-slate-100"
                  >
                    <span className="font-medium text-slate-800">
                      {idx + 1}. {step.heading}
                    </span>
                    <span className="font-mono text-slate-600 shrink-0">
                      {step.startTime} - {step.endTime}
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        )}

      {history.length > 0 && (
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <History className="h-3.5 w-3.5 text-slate-500" />
            <span>Schedule History</span>
          </div>
          <ul className="space-y-2">
            {history.map((item, idx) => (
              <li
                key={item.id || `${item.eventType}-${idx}`}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 rounded-md bg-slate-50 px-3 py-2 text-xs border border-slate-100"
              >
                <span className="text-slate-700 font-medium">
                  {item.publicNote || item.eventType.replaceAll("_", " ")}
                </span>
                <span className="text-slate-400 shrink-0">
                  {formatScheduledDateTime(item.occurredAt)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
