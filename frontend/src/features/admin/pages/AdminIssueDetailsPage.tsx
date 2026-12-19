import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import {
  ArrowLeft,
  Calendar,
  CalendarClock,
  CheckCircle2,
  History,
  XCircle,
  AlertCircle,
  MessageSquare,
  ShieldAlert,
  Camera,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  ConfirmationModal,
  RejectReasonModal,
  AdminLoadingState,
  AdminErrorState,
  JanAICommunityAnalysisCard,
} from "../components";
import { PostponementDecisionModal } from "../components/provider-releases/PostponementDecisionModal";
import { StatusBadge } from "../../../components/UI/StatusBadge";
import { UploadedFileView } from "../../../components/UI/UploadedFileView";
import { IssueDetailsContent } from "../../issues/components/IssueDetailsContent";
import { IssueCommentsModal } from "../../issues/components/IssueCommentsModal";
import { getIssueById } from "../../issues/services/issueService";
import { approveIssue, rejectIssue } from "../services/adminService";
import { adminExecutionService } from "../services/adminExecutionService";
import { getIssueAIAnalysis, triggerIssueAIAnalysis } from "../services/adminAIService";
import type { Issue } from "../../issues/types/issue";
import type { IssueAIAnalysis } from "../types/adminAITypes";
import { formatDate, formatScheduledDateTime } from "../../../utils/date";
import { formatPaiseToINR } from "../utils/currency";

export const AdminIssueDetailsPage: React.FC = () => {
  const { issueId } = useParams<{ issueId: string }>();

  const [issue, setIssue] = useState<Issue | null>(null);
  const [loadingIssue, setLoadingIssue] = useState(Boolean(issueId));
  const [issueError, setIssueError] = useState(issueId ? "" : "Invalid issue ID.");

  // JanAI Analysis State
  const [analysis, setAnalysis] = useState<IssueAIAnalysis | null>(null);
  const [loadingAnalysis, setLoadingAnalysis] = useState(Boolean(issueId));
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [isRetryingAnalysis, setIsRetryingAnalysis] = useState(false);

  // Moderation state
  const [approveModalOpen, setApproveModalOpen] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [rejectError, setRejectError] = useState("");
  const [isSubmittingDecision, setIsSubmittingDecision] = useState(false);
  const [actionSuccess, setActionSuccess] = useState("");
  const [actionError, setActionError] = useState("");

  const [isCommentsOpen, setIsCommentsOpen] = useState(false);

  // Completion proof review state
  const [completionApproveOpen, setCompletionApproveOpen] = useState(false);
  const [completionRejectOpen, setCompletionRejectOpen] = useState(false);
  const [completionRejectionReason, setCompletionRejectionReason] = useState("");
  const [completionRejectError, setCompletionRejectError] = useState("");
  const [isReviewingCompletion, setIsReviewingCompletion] = useState(false);
  const [completionActionError, setCompletionActionError] = useState("");

  // Postponement request review state
  const [postponementDecisionTarget, setPostponementDecisionTarget] = useState<
    "APPROVE" | "REJECT" | null
  >(null);
  const [isReviewingPostponement, setIsReviewingPostponement] = useState(false);
  const [postponementReviewError, setPostponementReviewError] = useState("");

  useEffect(() => {
    let isMounted = true;
    if (!issueId) return;

    getIssueById(issueId)
      .then((response) => {
        if (isMounted) setIssue(response.issue);
      })
      .catch((err: unknown) => {
        if (isMounted) {
          const msg =
            (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
            "Failed to load issue details.";
          setIssueError(msg);
        }
      })
      .finally(() => {
        if (isMounted) setLoadingIssue(false);
      });

    getIssueAIAnalysis(issueId)
      .then((response) => {
        if (isMounted) setAnalysis(response.analysis);
      })
      .catch((err: unknown) => {
        if (isMounted) {
          const msg =
            (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
            "Failed to retrieve JanAI analysis.";
          setAnalysisError(msg);
        }
      })
      .finally(() => {
        if (isMounted) setLoadingAnalysis(false);
      });

    return () => {
      isMounted = false;
    };
  }, [issueId]);

  const handleRetryAnalysis = async () => {
    if (!issueId) return;
    setIsRetryingAnalysis(true);
    setAnalysisError(null);
    try {
      const response = await triggerIssueAIAnalysis(issueId);
      setAnalysis(response.analysis);
      setActionSuccess("JanAI analysis successfully updated.");
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to analyze comments. Please try again later.";
      setAnalysisError(msg);
    } finally {
      setIsRetryingAnalysis(false);
    }
  };

  const handleConfirmApprove = async () => {
    if (!issue) return;
    try {
      setIsSubmittingDecision(true);
      setActionError("");
      const response = await approveIssue(issue.id);
      setIssue(response.issue);
      setApproveModalOpen(false);
      setActionSuccess(response.message || "Issue approved successfully.");
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to approve issue. Please try again.";
      setActionError(msg);
    } finally {
      setIsSubmittingDecision(false);
    }
  };

  const handleConfirmReject = async () => {
    if (!issue) return;
    const trimmed = rejectionReason.trim();
    if (!trimmed) {
      setRejectError("Rejection reason cannot be empty.");
      return;
    }
    if (trimmed.length > 1000) {
      setRejectError("Rejection reason cannot exceed 1000 characters.");
      return;
    }

    try {
      setIsSubmittingDecision(true);
      setActionError("");
      const response = await rejectIssue(issue.id, trimmed);
      setIssue(response.issue);
      setRejectModalOpen(false);
      setRejectionReason("");
      setRejectError("");
      setActionSuccess(response.message || "Issue rejected successfully.");
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to reject issue. Please try again.";
      setActionError(msg);
      setRejectError(msg);
    } finally {
      setIsSubmittingDecision(false);
    }
  };

  const handleConfirmApproveCompletion = async () => {
    if (!issue) return;
    try {
      setIsReviewingCompletion(true);
      setCompletionActionError("");
      await adminExecutionService.reviewCompletion(issue.id, "APPROVE");
      const refreshed = await getIssueById(issue.id);
      setIssue(refreshed.issue);
      setCompletionApproveOpen(false);
      toast.success(
        refreshed.issue.fundingSnapshot?.fundingType === "COMMUNITY_FUNDING"
          ? "Completion approved and final release credited."
          : "Completion proof approved and issue marked RESOLVED."
      );
      setActionSuccess("Completion approved and issue marked RESOLVED.");
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to approve completion.";
      setCompletionActionError(msg);
      toast.error(msg);
    } finally {
      setIsReviewingCompletion(false);
    }
  };

  const handleConfirmRejectCompletion = async () => {
    if (!issue) return;
    const trimmed = completionRejectionReason.trim();
    if (!trimmed) {
      setCompletionRejectError("Rejection reason is required.");
      return;
    }
    try {
      setIsReviewingCompletion(true);
      setCompletionActionError("");
      await adminExecutionService.reviewCompletion(issue.id, "REJECT", trimmed);
      const refreshed = await getIssueById(issue.id);
      setIssue(refreshed.issue);
      setCompletionRejectOpen(false);
      setCompletionRejectionReason("");
      setCompletionRejectError("");
      toast.success("Completion proof rejected.");
      setActionSuccess("Completion proof rejected and provider notified.");
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to reject completion proof.";
      setCompletionRejectError(msg);
      setCompletionActionError(msg);
      toast.error(msg);
    } finally {
      setIsReviewingCompletion(false);
    }
  };

  const handleConfirmPostponementDecision = async (decisionMessage: string) => {
    if (!issue || !postponementDecisionTarget) return;
    try {
      setIsReviewingPostponement(true);
      setPostponementReviewError("");
      await adminExecutionService.reviewPostponement(
        issue.id,
        postponementDecisionTarget,
        decisionMessage
      );
      const refreshed = await getIssueById(issue.id);
      setIssue(refreshed.issue);
      const verb =
        postponementDecisionTarget === "APPROVE" ? "approved" : "rejected";
      setPostponementDecisionTarget(null);
      toast.success(`Postponement request ${verb}.`);
      setActionSuccess(`Work postponement request ${verb}.`);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to submit postponement decision.";
      setPostponementReviewError(msg);
      toast.error(msg);
    } finally {
      setIsReviewingPostponement(false);
    }
  };

  if (loadingIssue) {
    return <AdminLoadingState message="Loading issue details & AI analysis..." />;
  }

  if (issueError || !issue) {
    return (
      <div className="p-6">
        <AdminErrorState message={issueError || "Issue not found."} />
      </div>
    );
  }

  const inInteractionWindow = issue.status === "REPORTED" && issue.isReviewEligible === false;
  const canModerate = issue.status === "REPORTED" && !inInteractionWindow;
  const completionProofs = issue.executionDetails?.completionProofs ?? [];
  const completionStatus = issue.executionDetails?.completionStatus;
  const showCompletionPanel =
    (issue.status === "PLANNED" || issue.status === "RESOLVED") &&
    (completionProofs.length > 0 || Boolean(completionStatus));
  const isCommunityFunded =
    issue.fundingSnapshot?.fundingType === "COMMUNITY_FUNDING";
  const finalReleasePaise = issue.fundingSnapshot?.finalReleasePaise ?? 0;
  const originalRoadmap =
    issue.executionDetails?.originalSchedule?.executionRoadmap?.length
      ? issue.executionDetails.originalSchedule.executionRoadmap
      : issue.selectedProposal?.executionRoadmap ?? [];
  const activeRoadmap =
    issue.executionDetails?.activeSchedule?.executionRoadmap?.length
      ? issue.executionDetails.activeSchedule.executionRoadmap
      : originalRoadmap;
  const completionReviewHistory = issue.executionDetails?.completionReviewHistory ?? [];
  const activePostponementRequest = issue.executionDetails?.activePostponementRequest;
  const scheduleHistory = issue.executionDetails?.scheduleHistory ?? [];
  const showScheduleOversightPanel =
    (issue.status === "PLANNED" || issue.status === "RESOLVED") &&
    Boolean(
      issue.executionDetails?.activeSchedule ||
        activePostponementRequest ||
        scheduleHistory.length > 0
    );

  return (
    <div className="p-6 space-y-6">
      {/* Top Navigation */}
      <div className="flex items-center justify-between">
        <Link
          to="/admin/issues"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Issue Review Queue</span>
        </Link>
      </div>

      {/* Global Alerts */}
      {actionSuccess && (
        <div className="flex items-center justify-between rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800 shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span className="font-semibold">{actionSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionSuccess("")}
            className="text-emerald-600 hover:text-emerald-800 font-bold ml-2 cursor-pointer"
          >
            &times;
          </button>
        </div>
      )}

      {actionError && !approveModalOpen && !rejectModalOpen && (
        <div className="flex items-center justify-between rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800 shadow-xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError("")}
            className="text-red-600 hover:text-red-800 font-bold ml-2 cursor-pointer"
          >
            &times;
          </button>
        </div>
      )}

      {/* Admin Review Action Banner */}
      {inInteractionWindow && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-amber-900">
                In Interaction Window — Read-Only View
              </p>
              <p className="mt-1 text-xs text-amber-800">
                Approve and reject actions remain disabled until the community interaction window closes
                {issue.reviewEligibleAt
                  ? ` (${formatScheduledDateTime(issue.reviewEligibleAt)})`
                  : ""}.
              </p>
            </div>
            <span className="inline-flex w-fit items-center rounded-full border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-800">
              In Interaction Window
            </span>
          </div>
        </div>
      )}

      {canModerate && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-indigo-900 font-semibold">
                <ShieldAlert className="h-5 w-5 text-indigo-600" />
                <span>Administrator Moderation Panel</span>
              </div>
              <p className="mt-1 text-xs text-indigo-700">
                This issue is currently in <strong>{issue.status}</strong> status. Consult JanAI Community Analysis below before verifying or rejecting.
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setApproveModalOpen(true);
                  setActionError("");
                }}
                disabled={isSubmittingDecision}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Approve Issue</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRejectModalOpen(true);
                  setRejectionReason("");
                  setRejectError("");
                  setActionError("");
                }}
                disabled={isSubmittingDecision}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-red-700 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <XCircle className="h-4 w-4" />
                <span>Reject Issue</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Work Schedule & Postponement Review Panel */}
      {showScheduleOversightPanel && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2 text-slate-900 font-semibold">
              <Calendar className="h-4 w-4 text-indigo-600" />
              <span>Execution Schedule &amp; Postponement Oversight</span>
            </div>
            {issue.status === "RESOLVED" ? (
              <StatusBadge status="RESOLVED" className="text-[11px] py-0.5" />
            ) : (
              issue.executionDetails?.executionStatus && (
                <StatusBadge
                  status={issue.executionDetails.executionStatus}
                  className="text-[11px] py-0.5"
                />
              )
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-slate-500 font-medium">Active Scheduled Start</p>
              <p className="mt-1 font-semibold text-slate-900">
                {issue.executionDetails?.activeSchedule?.scheduledStartAt
                  ? formatScheduledDateTime(
                      issue.executionDetails.activeSchedule.scheduledStartAt,
                      issue.executionDetails.activeSchedule.timezone
                    )
                  : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-slate-500 font-medium">Active Scheduled Completion</p>
              <p className="mt-1 font-semibold text-slate-900">
                {issue.executionDetails?.activeSchedule?.scheduledCompletionAt
                  ? formatScheduledDateTime(
                      issue.executionDetails.activeSchedule.scheduledCompletionAt,
                      issue.executionDetails.activeSchedule.timezone
                    )
                  : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-slate-500 font-medium">Funding Model</p>
              <p className="mt-1 font-semibold text-slate-900">
                {isCommunityFunded ? "Community Funded" : "NGO Own-Funded"}
              </p>
            </div>
          </div>

          {activePostponementRequest && (
            <div
              className={`rounded-lg border p-4 space-y-3 ${
                activePostponementRequest.status === "PENDING"
                  ? "border-amber-200 bg-amber-50/80"
                  : activePostponementRequest.status === "APPROVED"
                  ? "border-purple-200 bg-purple-50/60"
                  : "border-slate-200 bg-slate-50/60"
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <CalendarClock className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>Postponement Request</span>
                  <StatusBadge
                    status={activePostponementRequest.status}
                    className="text-[11px] py-0.5"
                  />
                </div>
                <span className="text-[11px] text-slate-500">
                  Requested:{" "}
                  {formatScheduledDateTime(activePostponementRequest.requestedAt)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-slate-500">Referenced Schedule</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {formatScheduledDateTime(
                      activePostponementRequest.referencedScheduleStartAt
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Supporting Proof Document</p>
                  <div className="mt-0.5">
                    <UploadedFileView
                      file={activePostponementRequest.proofDocument}
                      className="text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="text-xs">
                <p className="text-slate-500">Provider&apos;s Reason</p>
                <p className="mt-0.5 text-slate-800 whitespace-pre-wrap">
                  {activePostponementRequest.reason}
                </p>
              </div>

              {activePostponementRequest.adminDecisionMessage && (
                <div className="text-xs border-t border-slate-200/70 pt-2">
                  <p className="text-slate-500">Admin Decision Message</p>
                  <p className="mt-0.5 text-slate-800 font-medium">
                    {activePostponementRequest.adminDecisionMessage}
                  </p>
                </div>
              )}

              {issue.status === "PLANNED" &&
                activePostponementRequest.status === "PENDING" && (
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPostponementReviewError("");
                        setPostponementDecisionTarget("REJECT");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Reject Postponement</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPostponementReviewError("");
                        setPostponementDecisionTarget("APPROVE");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Approve Postponement</span>
                    </button>
                  </div>
                )}
            </div>
          )}

          {scheduleHistory.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                <History className="h-3.5 w-3.5 text-slate-500" />
                <span>Schedule History</span>
              </div>
              <ul className="space-y-1">
                {scheduleHistory.map((h, idx) => (
                  <li
                    key={h.id || `${h.eventType}-${idx}`}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 rounded bg-slate-50 px-3 py-1.5 border border-slate-100"
                  >
                    <span className="text-slate-700">
                      {h.publicNote || h.eventType}
                    </span>
                    <span className="text-slate-400 shrink-0">
                      {formatScheduledDateTime(h.occurredAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Completion Proof Verification Panel */}
      {showCompletionPanel && (
        <div
          id="completion-review"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2 text-slate-900 font-semibold">
                <Camera className="h-4 w-4 text-amber-600" />
                <span>Completion Proof Review</span>
                {completionStatus && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                      completionStatus === "PENDING"
                        ? "border-amber-200 bg-amber-50 text-amber-800"
                        : completionStatus === "REJECTED"
                        ? "border-red-200 bg-red-50 text-red-700"
                        : "border-emerald-200 bg-emerald-50 text-emerald-700"
                    }`}
                  >
                    {completionStatus}
                  </span>
                )}
              </div>
              {issue.executionDetails?.completionSubmittedAt && (
                <p className="text-xs text-slate-500 mt-1">
                  Submitted on {formatDate(issue.executionDetails.completionSubmittedAt)}
                  {isCommunityFunded && finalReleasePaise > 0
                    ? ` • Approving releases ${formatPaiseToINR(finalReleasePaise)} to provider wallet`
                    : ""}
                </p>
              )}
            </div>

            {issue.status === "PLANNED" && completionStatus === "PENDING" && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setCompletionActionError("");
                    setCompletionApproveOpen(true);
                  }}
                  disabled={isReviewingCompletion}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Approve Completion</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCompletionRejectionReason("");
                    setCompletionRejectError("");
                    setCompletionActionError("");
                    setCompletionRejectOpen(true);
                  }}
                  disabled={isReviewingCompletion}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                >
                  <XCircle className="h-4 w-4" />
                  <span>Reject Proof</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-slate-500 font-medium">Scheduled Completion Time</p>
              <p className="mt-1 font-semibold text-slate-900">
                {issue.executionDetails?.activeSchedule?.scheduledCompletionAt
                  ? formatScheduledDateTime(
                      issue.executionDetails.activeSchedule.scheduledCompletionAt,
                      issue.executionDetails.activeSchedule.timezone
                    )
                  : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-slate-500 font-medium">Actual Work Started</p>
              <p className="mt-1 font-semibold text-slate-900">
                {issue.executionDetails?.actualStartedAt
                  ? formatScheduledDateTime(issue.executionDetails.actualStartedAt)
                  : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-slate-500 font-medium">Final Release Amount</p>
              <p className="mt-1 font-bold font-mono text-emerald-700">
                {isCommunityFunded
                  ? formatPaiseToINR(finalReleasePaise)
                  : "NGO Self-Funded"}
              </p>
            </div>
          </div>

          {issue.executionDetails?.completionDescription && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-xs text-slate-800">
              <p className="font-semibold text-slate-600 mb-1">Provider Completion Remarks</p>
              <p className="whitespace-pre-wrap">{issue.executionDetails.completionDescription}</p>
            </div>
          )}

          {(originalRoadmap.length > 0 || activeRoadmap.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {originalRoadmap.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5">
                  <p className="font-semibold text-slate-700">Original Proposal Roadmap</p>
                  <ul className="space-y-1">
                    {originalRoadmap.map((step, idx) => (
                      <li key={step.id || idx} className="flex items-center justify-between gap-2 text-slate-600">
                        <span className="truncate">{idx + 1}. {step.heading}</span>
                        <span className="font-mono shrink-0">{step.startTime} - {step.endTime}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {activeRoadmap.length > 0 && (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50/30 p-3 space-y-1.5">
                  <p className="font-semibold text-indigo-900">Current Active Roadmap</p>
                  <ul className="space-y-1">
                    {activeRoadmap.map((step, idx) => (
                      <li key={step.id || idx} className="flex items-center justify-between gap-2 text-slate-700">
                        <span className="truncate font-medium">{idx + 1}. {step.heading}</span>
                        <span className="font-mono shrink-0">{step.startTime} - {step.endTime}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {completionStatus === "REJECTED" &&
            issue.executionDetails?.completionRejectionReason && (
              <div className="rounded-lg border border-red-200 bg-red-50/70 p-3 text-xs text-red-800">
                <strong>Rejection Reason:</strong>{" "}
                {issue.executionDetails.completionRejectionReason}
              </div>
            )}

          {completionProofs.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {completionProofs.map((proof, idx) => (
                <a
                  key={proof.key || idx}
                  href={proof.url}
                  target="_blank"
                  rel="noreferrer"
                  className="group relative aspect-video overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
                >
                  <img
                    src={proof.url}
                    alt={`Completion proof ${idx + 1}`}
                    className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                  />
                </a>
              ))}
            </div>
          )}

          {completionReviewHistory.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
              <p className="font-semibold text-slate-700">Completion Review History</p>
              <ul className="space-y-1">
                {completionReviewHistory.map((entry, idx) => (
                  <li
                    key={entry.id || idx}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 rounded bg-slate-50 px-3 py-1.5 border border-slate-100"
                  >
                    <span className="text-slate-700">
                      <strong>{entry.status}</strong> ({entry.proofCount} photo{entry.proofCount === 1 ? "" : "s"})
                      {entry.rejectionReason ? ` — ${entry.rejectionReason}` : ""}
                    </span>
                    <span className="text-slate-400 shrink-0">
                      {formatScheduledDateTime(entry.reviewedAt || entry.submittedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* JanAI Community Analysis Section */}
      <JanAICommunityAnalysisCard
        analysis={analysis}
        loading={loadingAnalysis}
        error={analysisError}
        onRetry={handleRetryAnalysis}
        isRetrying={isRetryingAnalysis}
      />

      {/* Core Issue Presentation Details */}
      <IssueDetailsContent
        issue={issue}
        showJoinActivity={false}
        allowDonationActions={false}
        actions={
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsCommentsOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors shadow-xs cursor-pointer"
            >
              <MessageSquare className="h-4 w-4 text-slate-500" />
              <span>View Raw Comments</span>
            </button>
          </div>
        }
      />

      {/* Approve Confirmation Modal */}
      <ConfirmationModal
        isOpen={approveModalOpen}
        title="Approve Civic Issue"
        message={`Are you sure you want to verify and approve "${issue.title}"? This will mark the issue as VERIFIED and open the 5-day provider proposal window.`}
        confirmLabel="Confirm Approval"
        cancelLabel="Cancel"
        variant="primary"
        isLoading={isSubmittingDecision}
        errorMessage={actionError}
        onConfirm={handleConfirmApprove}
        onClose={() => setApproveModalOpen(false)}
      />

      {/* Reject Reason Modal */}
      <RejectReasonModal
        isOpen={rejectModalOpen}
        title="Reject Civic Issue"
        subtitle={`Provide a constructive reason explaining why "${issue.title}" is being rejected.`}
        placeholder="Explain why this issue is being rejected..."
        rejectionReason={rejectionReason}
        rejectError={rejectError || actionError}
        isRejecting={isSubmittingDecision}
        confirmButtonText="Confirm Rejection"
        cancelButtonText="Cancel"
        maxLength={1000}
        onReasonChange={(val) => {
          setRejectionReason(val);
          setRejectError("");
          setActionError("");
        }}
        onConfirm={handleConfirmReject}
        onClose={() => setRejectModalOpen(false)}
      />

      {/* Comments Drawer / Modal */}
      <IssueCommentsModal
        isOpen={isCommentsOpen}
        onClose={() => setIsCommentsOpen(false)}
        issue={issue}
        readOnly={true}
      />

      {/* Completion Approve Confirmation Modal */}
      <ConfirmationModal
        isOpen={completionApproveOpen}
        title="Approve Completion Proof"
        message={
          isCommunityFunded && finalReleasePaise > 0
            ? `Approve completion proof for "${issue.title}"? This will mark the issue RESOLVED and credit ${formatPaiseToINR(finalReleasePaise)} (final completion release) to the provider's internal JanFix wallet.`
            : `Approve completion proof for "${issue.title}"? This will mark the issue RESOLVED.`
        }
        confirmLabel="Confirm Approval"
        cancelLabel="Cancel"
        loadingLabel="Approving..."
        variant="primary"
        isLoading={isReviewingCompletion}
        errorMessage={completionActionError}
        onConfirm={handleConfirmApproveCompletion}
        onClose={() => {
          if (!isReviewingCompletion) setCompletionApproveOpen(false);
        }}
      />

      {/* Completion Reject Reason Modal */}
      <RejectReasonModal
        isOpen={completionRejectOpen}
        title="Reject Completion Proof"
        subtitle={`Explain what needs to be corrected in the completion proof for "${issue.title}".`}
        placeholder="Provide clear feedback for the service provider..."
        rejectionReason={completionRejectionReason}
        rejectError={completionRejectError || completionActionError}
        isRejecting={isReviewingCompletion}
        confirmButtonText="Confirm Rejection"
        cancelButtonText="Cancel"
        maxLength={1000}
        onReasonChange={(val) => {
          setCompletionRejectionReason(val);
          setCompletionRejectError("");
          setCompletionActionError("");
        }}
        onConfirm={handleConfirmRejectCompletion}
        onClose={() => {
          if (!isReviewingCompletion) setCompletionRejectOpen(false);
        }}
      />
      {/* Postponement Review Modal */}
      {postponementDecisionTarget && (
        <PostponementDecisionModal
          isOpen={Boolean(postponementDecisionTarget)}
          issueTitle={issue.title}
          decision={postponementDecisionTarget}
          isSubmitting={isReviewingPostponement}
          errorMessage={postponementReviewError}
          onConfirm={handleConfirmPostponementDecision}
          onClose={() => {
            if (!isReviewingPostponement) setPostponementDecisionTarget(null);
          }}
        />
      )}
    </div>
  );
};
export default AdminIssueDetailsPage;
