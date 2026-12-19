import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  Camera,
  CheckCircle2,
  Clock,
  History,
  PlayCircle,
  XCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import { StatusBadge } from "../../../../components/UI/StatusBadge";
import { ConfirmationModal } from "../../../../components/UI/ConfirmationModal";
import { UploadedFileView } from "../../../../components/UI/UploadedFileView";
import type { Issue } from "../../../issues/types/issue";
import { providerExecutionService } from "../../services/providerExecutionService";
import { PostponementRequestModal } from "./PostponementRequestModal";
import { RescheduleWorkModal } from "./RescheduleWorkModal";
import { UpdateCompletionModal } from "./UpdateCompletionModal";
import { ExpectedStartDateModal } from "./ExpectedStartDateModal";
import {
  formatScheduledDateTime,
  formatTimeRemaining,
  isCompletionEligible,
  resolveScheduledCompletionMs,
} from "../../../../utils/date";

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

interface ProviderWorkScheduleSectionProps {
  issue: Issue;
  onIssueUpdated: (updated: Issue) => void;
  compact?: boolean;
}

export const ProviderWorkScheduleSection: React.FC<
  ProviderWorkScheduleSectionProps
> = ({ issue, onIssueUpdated, compact = false }) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [postponeOpen, setPostponeOpen] = useState(false);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [completionModalOpen, setCompletionModalOpen] = useState(false);
  const [expectedStartDateOpen, setExpectedStartDateOpen] = useState(false);
  const [startConfirmOpen, setStartConfirmOpen] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState("");

  useEffect(() => {
    const syncNow = () => setNowMs(Date.now());
    const completionMs = resolveScheduledCompletionMs(issue);
    const startMs = issue.executionDetails?.activeSchedule?.scheduledStartAt
      ? new Date(issue.executionDetails.activeSchedule.scheduledStartAt).getTime()
      : null;
    const candidates = [completionMs, startMs].filter(
      (ms): ms is number => ms !== null && !Number.isNaN(ms) && ms > Date.now()
    );
    const nextBoundary = candidates.length > 0 ? Math.min(...candidates) : null;
    const delayMs =
      nextBoundary !== null && nextBoundary - Date.now() <= 24 * 60 * 60 * 1000
        ? Math.max(500, nextBoundary - Date.now() + 250)
        : null;

    const timer = delayMs !== null ? setTimeout(syncNow, delayMs) : null;
    window.addEventListener("focus", syncNow);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("focus", syncNow);
    };
  }, [issue]);

  const exec = issue.executionDetails;
  const execStatus = exec?.executionStatus;
  const activeSchedule = exec?.activeSchedule;
  const originalSchedule = exec?.originalSchedule;
  const activeRequest = exec?.activePostponementRequest;
  const scheduleHistory = exec?.scheduleHistory ?? [];

  const activeStartMs = activeSchedule?.scheduledStartAt
    ? new Date(activeSchedule.scheduledStartAt).getTime()
    : null;
  const hasValidActiveStart = activeStartMs !== null && !Number.isNaN(activeStartMs);

  const isNgoOwnFunded =
    issue.fundingSnapshot?.fundingType === "NGO_OWN_FUNDING" ||
    issue.selectedProposal?.fundingType === "NGO_OWN_FUNDING";

  const needsNgoInitialSchedule =
    isNgoOwnFunded &&
    issue.status === "PLANNED" &&
    !hasValidActiveStart &&
    !exec?.actualStartedAt &&
    (execStatus === "UPCOMING" || !execStatus) &&
    !exec?.completionStatus;

  const isWithinPostponementWindow =
    hasValidActiveStart &&
    nowMs >= activeStartMs - TWENTY_FOUR_HOURS_MS &&
    nowMs < activeStartMs;

  const canStartWork =
    issue.status === "PLANNED" &&
    (execStatus === "DELAYED" ||
      ((execStatus === "UPCOMING" || execStatus === "RESCHEDULED") &&
        hasValidActiveStart &&
        nowMs >= activeStartMs));

  const canRequestPostponement =
    issue.status === "PLANNED" &&
    (execStatus === "UPCOMING" || execStatus === "RESCHEDULED") &&
    isWithinPostponementWindow;

  const canReschedule =
    issue.status === "PLANNED" && execStatus === "POSTPONED";

  const completionEligible = isCompletionEligible(issue, nowMs);
  const scheduledCompletionMs = resolveScheduledCompletionMs(issue);
  const activeRoadmap =
    activeSchedule?.executionRoadmap && activeSchedule.executionRoadmap.length > 0
      ? activeSchedule.executionRoadmap
      : issue.selectedProposal?.executionRoadmap ?? [];

  const showCompletionSection =
    issue.status === "PLANNED" &&
    (execStatus === "ONGOING" ||
      execStatus === "DELAYED" ||
      Boolean(exec?.completionStatus));

  const countdown = formatTimeRemaining(activeSchedule?.scheduledStartAt, nowMs);

  const handleConfirmStartWork = async () => {
    setIsStarting(true);
    setStartError("");
    try {
      const updated = await providerExecutionService.startWork(issue.id);
      toast.success("Work marked as started (ONGOING).");
      setStartConfirmOpen(false);
      onIssueUpdated(updated);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to start work.";
      setStartError(msg);
      toast.error(msg);
    } finally {
      setIsStarting(false);
    }
  };

  if (issue.status !== "PLANNED" && issue.status !== "RESOLVED") {
    return null;
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <Calendar className="h-5 w-5 text-emerald-600" />
          <h2 className="text-base sm:text-lg font-semibold text-slate-900">
            Execution Schedule &amp; Work Actions
          </h2>
        </div>
        <div className="flex items-center gap-2">
          {issue.status === "RESOLVED" ? (
            <StatusBadge status="RESOLVED" />
          ) : (
            execStatus && <StatusBadge status={execStatus} />
          )}
        </div>
      </div>

      {/* Legacy missing schedule warning */}
      {exec?.hasMissingOrInvalidSchedule && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            This project was released prior to timestamped scheduling and does not have a
            valid scheduled start time recorded. You can continue using the completion
            proof workflow below.
          </span>
        </div>
      )}

      {/* Schedule grid */}
      {(activeSchedule || originalSchedule || exec?.actualStartedAt) && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          {activeSchedule && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="text-slate-500 font-medium">Active Scheduled Start</p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {formatScheduledDateTime(
                  activeSchedule.scheduledStartAt,
                  activeSchedule.timezone
                )}
              </p>
              {issue.status === "PLANNED" &&
                (execStatus === "UPCOMING" ||
                  execStatus === "RESCHEDULED" ||
                  execStatus === "DELAYED") && (
                  <p
                    className={`mt-1 font-medium ${
                      countdown.isPast ? "text-amber-700" : "text-indigo-700"
                    }`}
                  >
                    {countdown.label}
                  </p>
                )}
            </div>
          )}

          {originalSchedule && (
            <div className="rounded-lg border border-slate-200 bg-white p-3.5">
              <p className="text-slate-500 font-medium">Original Proposal Schedule</p>
              <p className="mt-1 text-sm font-semibold text-slate-800">
                {formatScheduledDateTime(
                  originalSchedule.scheduledStartAt,
                  originalSchedule.timezone
                )}
              </p>
            </div>
          )}

          {exec?.actualStartedAt && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5">
              <p className="text-emerald-700 font-medium">Actual Work Started</p>
              <p className="mt-1 text-sm font-bold text-emerald-900">
                {formatScheduledDateTime(exec.actualStartedAt)}
              </p>
            </div>
          )}

          {scheduledCompletionMs !== null && (
            <div className="rounded-lg border border-slate-200 bg-white p-3.5 sm:col-span-3">
              <p className="text-slate-500 font-medium">Scheduled Completion Time (Roadmap End)</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {formatScheduledDateTime(
                  new Date(scheduledCompletionMs).toISOString(),
                  activeSchedule?.timezone
                )}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Active Execution Roadmap */}
      {!compact && activeRoadmap.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-2">
          <p className="text-xs font-semibold text-slate-700">
            Active Execution Roadmap
          </p>
          <ul className="space-y-1.5">
            {[...activeRoadmap]
              .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
              .map((step, idx) => (
                <li
                  key={step.id || `${step.heading}-${idx}`}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 rounded bg-white px-3 py-2 text-xs border border-slate-200/80"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900">
                      {idx + 1}. {step.heading}
                    </span>
                    <p className="text-slate-600 text-[11px] truncate">
                      {step.description}
                    </p>
                  </div>
                  <span className="font-mono text-slate-700 font-medium shrink-0">
                    {step.startTime} - {step.endTime}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      )}

      {/* Status-specific banners */}
      {issue.status === "PLANNED" && execStatus === "POSTPONEMENT_REQUESTED" && activeRequest && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/80 p-4 space-y-2 text-xs text-amber-950">
          <div className="flex items-center gap-2 font-semibold">
            <Clock className="h-4 w-4 text-amber-600 shrink-0" />
            <span>Postponement Request Pending Admin Review</span>
          </div>
          <p className="text-amber-900">
            <strong>Reason:</strong> {activeRequest.reason}
          </p>
          <div className="flex items-center gap-2">
            <span className="font-medium">Proof:</span>
            <UploadedFileView file={activeRequest.proofDocument} className="text-xs" />
          </div>
        </div>
      )}

      {issue.status === "PLANNED" && execStatus === "POSTPONED" && (
        <div className="rounded-lg border border-purple-200 bg-purple-50/80 p-4 space-y-2 text-xs text-purple-950">
          <div className="flex items-center gap-2 font-semibold">
            <CalendarClock className="h-4 w-4 text-purple-700 shrink-0" />
            <span>Postponement Approved — Submit Replacement Schedule</span>
          </div>
          {activeRequest?.adminDecisionMessage && (
            <p>
              <strong>Admin note:</strong> {activeRequest.adminDecisionMessage}
            </p>
          )}
          <p className="text-purple-800">
            Please submit your new start date and time. No second admin approval is
            required.
          </p>
        </div>
      )}

      {issue.status === "PLANNED" &&
        (execStatus === "UPCOMING" || execStatus === "RESCHEDULED") &&
        activeRequest?.status === "REJECTED" && (
          <div className="rounded-lg border border-red-200 bg-red-50/70 p-4 space-y-1 text-xs text-red-900">
            <div className="flex items-center gap-2 font-semibold">
              <XCircle className="h-4 w-4 text-red-600 shrink-0" />
              <span>Previous Postponement Request Rejected</span>
            </div>
            {activeRequest.adminDecisionMessage && (
              <p>
                <strong>Admin decision:</strong> {activeRequest.adminDecisionMessage}
              </p>
            )}
            <p className="text-red-800">
              Your existing active schedule remains in effect.
            </p>
          </div>
        )}

      {issue.status === "PLANNED" && execStatus === "DELAYED" && (
        <div className="rounded-lg border border-red-200 bg-red-50/80 p-4 space-y-1.5 text-xs text-red-900">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
            <span>Work Marked Delayed</span>
          </div>
          <p>
            The 30-minute grace window after your scheduled start time has passed without
            marking work as started. Please mark work as started as soon as your team
            begins on-site.
          </p>
        </div>
      )}

      {needsNgoInitialSchedule && (
        <div className="rounded-lg border border-blue-200 bg-blue-50/80 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-blue-900">
          <div className="space-y-1">
            <p className="font-semibold">Set Expected Start Date to Activate Schedule</p>
            <p>
              Authority permission is approved. Set your expected work-start date to
              initialize the active execution schedule and enable postponement &amp;
              work-start controls.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setExpectedStartDateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 shrink-0 cursor-pointer"
          >
            <Calendar className="h-4 w-4" />
            <span>Set Expected Start Date</span>
          </button>
        </div>
      )}

      {/* Provider action buttons */}
      {issue.status === "PLANNED" && !needsNgoInitialSchedule && (
        <div className="flex flex-wrap items-center gap-3">
          {(execStatus === "UPCOMING" || execStatus === "RESCHEDULED") && (
            <button
              type="button"
              disabled={!canRequestPostponement}
              onClick={() => setPostponeOpen(true)}
              title={
                canRequestPostponement
                  ? "Request a postponement"
                  : "Postponement requests are available during the 24 hours before the scheduled start time."
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <CalendarClock className="h-4 w-4" />
              <span>Request Postponement</span>
            </button>
          )}

          {canReschedule && (
            <button
              type="button"
              onClick={() => setRescheduleOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              <Calendar className="h-4 w-4" />
              <span>Submit New Schedule</span>
            </button>
          )}

          {(execStatus === "UPCOMING" ||
            execStatus === "RESCHEDULED" ||
            execStatus === "DELAYED") && (
            <button
              type="button"
              disabled={!canStartWork}
              onClick={() => {
                setStartError("");
                setStartConfirmOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <PlayCircle className="h-4 w-4" />
              <span>Mark Work as Started</span>
            </button>
          )}

          {(execStatus === "UPCOMING" || execStatus === "RESCHEDULED") &&
            hasValidActiveStart &&
            !isWithinPostponementWindow &&
            nowMs < activeStartMs - TWENTY_FOUR_HOURS_MS && (
              <span className="text-[11px] text-slate-500">
                Postponement opens 24h before start (
                {formatScheduledDateTime(
                  new Date(activeStartMs - TWENTY_FOUR_HOURS_MS).toISOString(),
                  activeSchedule?.timezone
                )}
                ).
              </span>
            )}
        </div>
      )}

      {/* Completion Proof Section (ONGOING / legacy PLANNED) */}
      {!compact && showCompletionSection && (
        <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Camera className="h-4 w-4 text-emerald-600" />
              <span>Completion Proof Submission</span>
            </div>
            {exec?.completionStatus && (
              <StatusBadge status={exec.completionStatus} />
            )}
          </div>

          {exec?.completionStatus === "PENDING" ? (
            <div className="space-y-2 text-xs text-slate-700">
              <p className="flex items-center gap-1.5 font-medium text-amber-800">
                <Clock className="h-4 w-4 text-amber-600" />
                <span>
                  Completion proof is submitted and awaiting admin verification.
                </span>
              </p>
              {exec.completionDescription && (
                <p className="rounded-md bg-white border border-slate-200 p-2.5 text-slate-700">
                  <strong>Remarks:</strong> {exec.completionDescription}
                </p>
              )}
              {exec.completionProofs && exec.completionProofs.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  {exec.completionProofs.map((p, i) => (
                    <a
                      key={p.key || i}
                      href={p.url}
                      target="_blank"
                      rel="noreferrer"
                      className="aspect-video overflow-hidden rounded-md border border-slate-200 bg-white"
                    >
                      <img
                        src={p.url}
                        alt={`Completion proof ${i + 1}`}
                        className="h-full w-full object-cover"
                      />
                    </a>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              {exec?.completionStatus === "REJECTED" &&
                exec.completionRejectionReason && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                    <strong>Previous proof rejected:</strong>{" "}
                    {exec.completionRejectionReason}
                  </div>
                )}

              {completionEligible ? (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <p className="text-slate-600">
                    The scheduled completion threshold has been reached. You may now
                    submit completion photos and remarks for admin verification.
                  </p>
                  <button
                    type="button"
                    onClick={() => setCompletionModalOpen(true)}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 shrink-0 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Update completion</span>
                  </button>
                </div>
              ) : (
                <div className="rounded-md border border-slate-200 bg-white p-3 text-slate-600">
                  {!exec?.actualStartedAt
                    ? "Completion submission unlocks after work has been marked as started and the active roadmap final end time has passed."
                    : scheduledCompletionMs !== null
                    ? `Completion submission will unlock at ${formatScheduledDateTime(
                        new Date(scheduledCompletionMs).toISOString(),
                        activeSchedule?.timezone
                      )}.`
                    : "A valid execution schedule is required before completion can be submitted."}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Schedule History */}
      {!compact && scheduleHistory.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <History className="h-3.5 w-3.5 text-slate-500" />
            <span>Schedule History</span>
          </div>
          <ul className="space-y-1.5">
            {scheduleHistory.map((item, idx) => (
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

      {activeSchedule && (
        <PostponementRequestModal
          isOpen={postponeOpen}
          issueId={issue.id}
          issueTitle={issue.title}
          activeScheduledStartAt={activeSchedule.scheduledStartAt}
          timezone={activeSchedule.timezone}
          onClose={() => setPostponeOpen(false)}
          onSuccess={onIssueUpdated}
        />
      )}

      <RescheduleWorkModal
        isOpen={rescheduleOpen}
        issueId={issue.id}
        issueTitle={issue.title}
        initialRoadmap={activeRoadmap}
        onClose={() => setRescheduleOpen(false)}
        onSuccess={onIssueUpdated}
      />

      <UpdateCompletionModal
        isOpen={completionModalOpen}
        issue={issue}
        onClose={() => setCompletionModalOpen(false)}
        onSuccess={onIssueUpdated}
      />

      <ExpectedStartDateModal
        isOpen={expectedStartDateOpen}
        issueId={issue.id}
        issueTitle={issue.title}
        initialDate={exec?.expectedStartDate}
        fundingType={isNgoOwnFunded ? "NGO_OWN_FUNDING" : "COMMUNITY_FUNDING"}
        onClose={() => setExpectedStartDateOpen(false)}
        onSuccess={onIssueUpdated}
      />

      <ConfirmationModal
        isOpen={startConfirmOpen}
        title="Confirm Work Commencement"
        message={`Mark "${issue.title}" as ONGOING now? Admins and relevant citizens will be notified that work has started.`}
        confirmLabel="Yes, Mark Work as Started"
        cancelLabel="Cancel"
        loadingLabel="Starting..."
        variant="primary"
        isLoading={isStarting}
        errorMessage={startError}
        onConfirm={handleConfirmStartWork}
        onClose={() => {
          if (!isStarting) setStartConfirmOpen(false);
        }}
      />
    </div>
  );
};
