import React, { useState, useEffect, useCallback, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ChevronDown,
  ChevronUp,
  UserCheck,
  Calendar,
  CalendarClock,
  Clock,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  History,
  Wallet,
  XCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  AdminSearchBar,
  AdminFilterSelect,
  AdminPagination,
  AdminLoadingState,
  AdminErrorState,
  AdminEmptyState,
} from "../index";
import { StatusBadge } from "../../../../components/UI/StatusBadge";
import { UploadedFileView } from "../../../../components/UI/UploadedFileView";
import {
  adminExecutionService,
  type AdminAwaitingCompletionItem,
} from "../../services/adminExecutionService";
import {
  formatDate,
  formatDateOnly,
  formatScheduledDateTime,
} from "../../../../utils/date";
import { formatPaiseToINR } from "../../utils/currency";
import { ReleaseIssueAccordionDetails } from "./ReleaseIssueAccordionDetails";
import { PostponementDecisionModal } from "./PostponementDecisionModal";

const PAGE_SIZE = 10;

type ExecutionFilterValue =
  | "ALL"
  | "UPCOMING"
  | "POSTPONEMENT_REQUESTED"
  | "POSTPONED"
  | "RESCHEDULED"
  | "ONGOING"
  | "DELAYED"
  | "MISSING_SCHEDULE";

const EXECUTION_STATUS_OPTIONS: Array<{
  value: ExecutionFilterValue;
  label: string;
}> = [
  { value: "ALL", label: "All Execution States" },
  { value: "UPCOMING", label: "Upcoming" },
  { value: "POSTPONEMENT_REQUESTED", label: "Postponement Requests" },
  { value: "POSTPONED", label: "Postponed" },
  { value: "RESCHEDULED", label: "Rescheduled" },
  { value: "ONGOING", label: "Ongoing" },
  { value: "DELAYED", label: "Delayed" },
  { value: "MISSING_SCHEDULE", label: "Missing Schedule" },
];

interface AwaitingCompletionTabProps {
  refreshSignal?: number;
  onDecisionSuccess?: () => void;
}

function CompletionProofStatusBadge({
  completionStatus,
}: {
  completionStatus?: "PENDING" | "APPROVED" | "REJECTED";
}) {
  if (completionStatus === "PENDING") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
        <Clock className="h-3 w-3 text-amber-600" />
        <span>Proof Pending Review</span>
      </span>
    );
  }
  if (completionStatus === "REJECTED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700">
        <AlertCircle className="h-3 w-3 text-red-600" />
        <span>Proof Rejected</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
      <span>Awaiting Proof</span>
    </span>
  );
}

type CompletionFilterValue = "ALL" | "PENDING" | "REJECTED" | "NOT_SUBMITTED";

const VALID_COMPLETION_FILTERS = new Set<CompletionFilterValue>([
  "ALL",
  "PENDING",
  "REJECTED",
  "NOT_SUBMITTED",
]);

const VALID_EXECUTION_FILTERS = new Set<ExecutionFilterValue>([
  "ALL",
  "UPCOMING",
  "POSTPONEMENT_REQUESTED",
  "POSTPONED",
  "RESCHEDULED",
  "ONGOING",
  "DELAYED",
  "MISSING_SCHEDULE",
]);

function parseCompletionFilterParam(raw: string | null): CompletionFilterValue {
  const upper = raw?.trim().toUpperCase();
  if (upper && VALID_COMPLETION_FILTERS.has(upper as CompletionFilterValue)) {
    return upper as CompletionFilterValue;
  }
  return "ALL";
}

function parseExecutionFilterParam(raw: string | null): ExecutionFilterValue {
  const upper = raw?.trim().toUpperCase();
  if (upper && VALID_EXECUTION_FILTERS.has(upper as ExecutionFilterValue)) {
    return upper as ExecutionFilterValue;
  }
  return "ALL";
}

export const AwaitingCompletionTab: React.FC<AwaitingCompletionTabProps> = ({
  refreshSignal = 0,
  onDecisionSuccess,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialIssueId = searchParams.get("issueId");

  const [items, setItems] = useState<AdminAwaitingCompletionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [completionStatus, setCompletionStatus] =
    useState<CompletionFilterValue>(() =>
      parseCompletionFilterParam(searchParams.get("completionStatus"))
    );
  const [executionStatus, setExecutionStatus] =
    useState<ExecutionFilterValue>(() =>
      parseExecutionFilterParam(searchParams.get("executionStatus"))
    );
  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [expandedIssueId, setExpandedIssueId] = useState<string | null>(
    initialIssueId
  );

  // Postponement review modal state
  const [reviewModalTarget, setReviewModalTarget] = useState<{
    item: AdminAwaitingCompletionItem;
    decision: "APPROVE" | "REJECT";
  } | null>(null);
  const [isReviewingPostponement, setIsReviewingPostponement] = useState(false);
  const [postponementReviewError, setPostponementReviewError] = useState("");

  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    setExpandedIssueId(searchParams.get("issueId"));

    const nextCompletion = parseCompletionFilterParam(
      searchParams.get("completionStatus")
    );
    const nextExecution = parseExecutionFilterParam(
      searchParams.get("executionStatus")
    );

    setCompletionStatus((prev) => {
      if (prev === nextCompletion) return prev;
      setPage(1);
      return nextCompletion;
    });
    setExecutionStatus((prev) => {
      if (prev === nextExecution) return prev;
      setPage(1);
      return nextExecution;
    });
  }, [searchParams]);

  const handleCompletionStatusChange = (val: string) => {
    const parsed = parseCompletionFilterParam(val);
    setCompletionStatus(parsed);
    setPage(1);
    const nextParams = new URLSearchParams(searchParams);
    if (parsed === "ALL") {
      nextParams.delete("completionStatus");
    } else {
      nextParams.set("completionStatus", parsed);
    }
    setSearchParams(nextParams);
  };

  const handleExecutionStatusChange = (val: string) => {
    const parsed = parseExecutionFilterParam(val);
    setExecutionStatus(parsed);
    setPage(1);
    const nextParams = new URLSearchParams(searchParams);
    if (parsed === "ALL") {
      nextParams.delete("executionStatus");
    } else {
      nextParams.set("executionStatus", parsed);
    }
    setSearchParams(nextParams);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchAwaitingCompletion = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    try {
      setLoading(true);
      setError(null);

      const data = await adminExecutionService.getAwaitingCompletion(
        {
          page,
          pageSize: PAGE_SIZE,
          search: debouncedSearch || undefined,
          completionStatus,
          executionStatus,
        },
        controller.signal
      );

      if (seqRef.current === seq) {
        setItems(data.issues);
        setTotalItems(data.pagination?.totalItems ?? data.issues.length);
        setTotalPages(Math.max(1, data.pagination?.totalPages ?? 1));
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError") return;
      if (seqRef.current !== seq) return;

      const axiosErr = err as {
        response?: { status?: number; data?: { message?: string } };
      };
      if (axiosErr?.response?.status === 429) {
        toast.error("Too many requests. Please wait a moment and try again.");
      }
      setError(
        axiosErr?.response?.data?.message ||
          "Failed to load projects awaiting completion."
      );
    } finally {
      if (seqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [page, debouncedSearch, completionStatus, executionStatus]);

  useEffect(() => {
    fetchAwaitingCompletion();
    return () => abortRef.current?.abort();
  }, [fetchAwaitingCompletion, refreshSignal]);

  const handleConfirmPostponementDecision = async (decisionMessage: string) => {
    if (!reviewModalTarget) return;
    setIsReviewingPostponement(true);
    setPostponementReviewError("");
    try {
      await adminExecutionService.reviewPostponement(
        reviewModalTarget.item.id,
        reviewModalTarget.decision,
        decisionMessage
      );
      toast.success(
        reviewModalTarget.decision === "APPROVE"
          ? "Postponement request approved."
          : "Postponement request rejected."
      );
      setReviewModalTarget(null);
      await fetchAwaitingCompletion();
      onDecisionSuccess?.();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to process postponement review.";
      setPostponementReviewError(msg);
      toast.error(msg);
    } finally {
      setIsReviewingPostponement(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row gap-3 lg:items-center">
        <div className="flex-1 max-w-md">
          <AdminSearchBar
            value={searchInput}
            onChange={setSearchInput}
            placeholder="Search by issue title, location, or provider..."
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AdminFilterSelect
            value={executionStatus}
            onChange={handleExecutionStatusChange}
            options={EXECUTION_STATUS_OPTIONS}
          />
          <AdminFilterSelect
            value={completionStatus}
            onChange={handleCompletionStatusChange}
            options={[
              { value: "ALL", label: "All Proof States" },
              { value: "PENDING", label: "Pending Review" },
              { value: "REJECTED", label: "Proof Rejected" },
              { value: "NOT_SUBMITTED", label: "Awaiting Submission" },
            ]}
          />
        </div>
      </div>

      {/* Execution Status Quick Filter Pills */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Execution status quick filters">
        {EXECUTION_STATUS_OPTIONS.map((opt) => {
          const active = executionStatus === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => handleExecutionStatusChange(opt.value)}
              className={`rounded-full px-3 py-1 text-xs font-medium border transition-colors cursor-pointer ${
                active
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {loading && items.length === 0 ? (
        <AdminLoadingState message="Loading projects awaiting completion..." />
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50/40">
          <AdminErrorState message={error} />
          <div className="px-6 pb-4">
            <button
              type="button"
              onClick={fetchAwaitingCompletion}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Retry
            </button>
          </div>
        </div>
      ) : items.length === 0 ? (
        <AdminEmptyState
          message={
            debouncedSearch || completionStatus !== "ALL" || executionStatus !== "ALL"
              ? "No awaiting-completion projects match the selected filters."
              : "No projects are currently awaiting completion after operational support release."
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white overflow-hidden">
            {items.map((item) => {
              const isExpanded = expandedIssueId === item.id;
              const providerName =
                item.selectedProvider?.displayName ||
                item.selectedProvider?.organizationName ||
                item.selectedProvider?.fullName ||
                "Selected Provider";
              const releasedAt =
                item.fundingSnapshot?.operationalSupportReleasedAt ||
                item.operationalSupportTransaction?.createdAt;
              const opPaise =
                item.operationalSupportTransaction?.amountPaise ??
                item.fundingSnapshot?.operationalSupportPaise ??
                0;
              const completionProofStatus =
                item.executionDetails?.completionStatus;

              return (
                <div key={item.id} className="bg-white">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedIssueId((prev) =>
                        prev === item.id ? null : item.id
                      )
                    }
                    aria-expanded={isExpanded}
                    className={`w-full px-4 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 text-left transition-colors cursor-pointer ${
                      isExpanded ? "bg-slate-50" : "hover:bg-slate-50/70"
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {item.title}
                        </span>
                        <StatusBadge
                          status={item.status}
                          className="text-[11px] py-0.5"
                        />
                        {item.executionDetails?.executionStatus && (
                          <StatusBadge
                            status={item.executionDetails.executionStatus}
                            className="text-[11px] py-0.5"
                          />
                        )}
                        {item.executionDetails?.hasMissingOrInvalidSchedule && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            <AlertTriangle className="h-3 w-3 text-amber-600" />
                            <span>Missing Schedule</span>
                          </span>
                        )}
                        <CompletionProofStatusBadge
                          completionStatus={completionProofStatus}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                          <UserCheck className="h-3 w-3 text-emerald-600 shrink-0" />
                          <span>{providerName}</span>
                        </span>
                        {item.executionDetails?.activeSchedule?.scheduledStartAt && (
                          <span className="inline-flex items-center gap-1 text-indigo-700 font-medium">
                            <Calendar className="h-3 w-3 shrink-0" />
                            <span>
                              Start:{" "}
                              {formatScheduledDateTime(
                                item.executionDetails.activeSchedule.scheduledStartAt,
                                item.executionDetails.activeSchedule.timezone
                              )}
                            </span>
                          </span>
                        )}
                        {releasedAt && (
                          <span>
                            Op. released: {formatDateOnly(releasedAt)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 shrink-0">
                      {item.fundingSnapshot?.fundingType === "NGO_OWN_FUNDING" ? (
                        <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                          NGO Self-Funded
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-bold font-mono text-indigo-800">
                          {formatPaiseToINR(opPaise)} credited
                        </span>
                      )}

                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                        <span>{isExpanded ? "Hide Details" : "View Details"}</span>
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 text-slate-500" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-slate-500" />
                        )}
                      </span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-4">
                      {/* Operational Support Transaction & Execution Strip */}
                      <div className="rounded-lg border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                        <div>
                          <p className="text-slate-500 flex items-center gap-1">
                            <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                            <span>Operational Support Credited</span>
                          </p>
                          <p className="mt-0.5 font-bold font-mono text-emerald-700">
                            {formatPaiseToINR(opPaise)}
                          </p>
                          {item.operationalSupportTransaction && (
                            <p className="text-[11px] text-slate-500 mt-0.5 font-mono truncate">
                              Ref: {item.operationalSupportTransaction.id}
                            </p>
                          )}
                        </div>
                        <div>
                          <p className="text-slate-500 flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                            <span>Released On</span>
                          </p>
                          <p className="mt-0.5 font-semibold text-slate-900">
                            {releasedAt ? formatDate(releasedAt) : "—"}
                          </p>
                          {item.operationalSupportTransaction?.releasedByName && (
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              By {item.operationalSupportTransaction.releasedByName}
                            </p>
                          )}
                        </div>
                        <div>
                          <p className="text-slate-500 flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                            <span>Active Schedule</span>
                          </p>
                          <p className="mt-0.5 font-semibold text-slate-900">
                            {item.executionDetails?.activeSchedule?.scheduledStartAt
                              ? formatScheduledDateTime(
                                  item.executionDetails.activeSchedule.scheduledStartAt,
                                  item.executionDetails.activeSchedule.timezone
                                )
                              : item.executionDetails?.expectedStartDate
                              ? formatDateOnly(item.executionDetails.expectedStartDate)
                              : "—"}
                          </p>
                          {item.executionDetails?.activeSchedule?.scheduledCompletionAt && (
                            <p className="text-[11px] text-slate-600 mt-0.5">
                              Completion:{" "}
                              {formatScheduledDateTime(
                                item.executionDetails.activeSchedule.scheduledCompletionAt,
                                item.executionDetails.activeSchedule.timezone
                              )}
                            </p>
                          )}
                          {item.executionDetails?.originalSchedule?.scheduledStartAt &&
                            item.executionDetails.originalSchedule.scheduledStartAt !==
                              item.executionDetails.activeSchedule?.scheduledStartAt && (
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                Original:{" "}
                                {formatScheduledDateTime(
                                  item.executionDetails.originalSchedule.scheduledStartAt,
                                  item.executionDetails.originalSchedule.timezone
                                )}
                              </p>
                            )}
                          {item.executionDetails?.actualStartedAt && (
                            <p className="text-[11px] text-emerald-700 mt-0.5 font-medium">
                              Started: {formatScheduledDateTime(item.executionDetails.actualStartedAt)}
                            </p>
                          )}
                        </div>
                        <div>
                          <p className="text-slate-500">
                            {item.fundingSnapshot?.fundingType === "NGO_OWN_FUNDING"
                              ? "Funding Model"
                              : "Pending Final Release"}
                          </p>
                          <p className="mt-0.5 font-bold font-mono text-slate-900">
                            {item.fundingSnapshot?.fundingType === "NGO_OWN_FUNDING"
                              ? "NGO Own-Funded"
                              : `${formatPaiseToINR(
                                  item.fundingSnapshot?.finalReleasePaise ?? 0
                                )} (${item.fundingSnapshot?.finalReleasePercent ?? 0}%)`}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {item.fundingSnapshot?.fundingType === "NGO_OWN_FUNDING"
                              ? "No internal wallet release applicable"
                              : "Credited upon completion approval"}
                          </p>
                        </div>
                      </div>

                      {/* Pending / Latest Postponement Request Review Panel */}
                      {item.executionDetails?.activePostponementRequest && (
                        <div
                          className={`rounded-lg border p-4 space-y-3 ${
                            item.executionDetails.activePostponementRequest.status === "PENDING"
                              ? "border-amber-200 bg-amber-50/80"
                              : item.executionDetails.activePostponementRequest.status === "APPROVED"
                              ? "border-purple-200 bg-purple-50/60"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                              <CalendarClock className="h-4 w-4 text-amber-600 shrink-0" />
                              <span>Postponement Request</span>
                              <StatusBadge
                                status={
                                  item.executionDetails.activePostponementRequest.status
                                }
                                className="text-[11px] py-0.5"
                              />
                            </div>
                            <span className="text-[11px] text-slate-500">
                              Requested:{" "}
                              {formatScheduledDateTime(
                                item.executionDetails.activePostponementRequest.requestedAt
                              )}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            <div>
                              <p className="text-slate-500">Referenced Schedule</p>
                              <p className="font-semibold text-slate-900 mt-0.5">
                                {formatScheduledDateTime(
                                  item.executionDetails.activePostponementRequest
                                    .referencedScheduleStartAt
                                )}
                              </p>
                            </div>
                            <div>
                              <p className="text-slate-500">Supporting Proof Document</p>
                              <div className="mt-0.5">
                                <UploadedFileView
                                  file={
                                    item.executionDetails.activePostponementRequest
                                      .proofDocument
                                  }
                                  className="text-xs"
                                />
                              </div>
                            </div>
                          </div>

                          <div className="text-xs">
                            <p className="text-slate-500">Provider&apos;s Reason</p>
                            <p className="mt-0.5 text-slate-800 whitespace-pre-wrap">
                              {item.executionDetails.activePostponementRequest.reason}
                            </p>
                          </div>

                          {item.executionDetails.activePostponementRequest
                            .adminDecisionMessage && (
                            <div className="text-xs border-t border-slate-200/70 pt-2">
                              <p className="text-slate-500">Admin Decision Message</p>
                              <p className="mt-0.5 text-slate-800 font-medium">
                                {
                                  item.executionDetails.activePostponementRequest
                                    .adminDecisionMessage
                                }
                              </p>
                            </div>
                          )}

                          {item.executionDetails.activePostponementRequest.status ===
                            "PENDING" && (
                            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setPostponementReviewError("");
                                  setReviewModalTarget({ item, decision: "REJECT" });
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                <span>Reject Request</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPostponementReviewError("");
                                  setReviewModalTarget({ item, decision: "APPROVE" });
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

                      {/* Schedule History */}
                      {item.executionDetails?.scheduleHistory &&
                        item.executionDetails.scheduleHistory.length > 0 && (
                          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                              <History className="h-3.5 w-3.5 text-slate-500" />
                              <span>Schedule History</span>
                            </div>
                            <ul className="space-y-1.5">
                              {item.executionDetails.scheduleHistory.map((h, idx) => (
                                <li
                                  key={h.id || `${h.eventType}-${idx}`}
                                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 rounded bg-slate-50 px-3 py-1.5 text-xs border border-slate-100"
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

                      {/* Completion Proof Status & Review Navigation */}
                      <div
                        className={`rounded-lg border p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                          completionProofStatus === "PENDING"
                            ? "border-amber-200 bg-amber-50/70"
                            : completionProofStatus === "REJECTED"
                            ? "border-red-200 bg-red-50/60"
                            : "border-slate-200 bg-white"
                        }`}
                      >
                        <div className="space-y-1 text-xs">
                          <div className="flex items-center gap-2 font-semibold text-slate-900">
                            {completionProofStatus === "PENDING" ? (
                              <CheckCircle2 className="h-4 w-4 text-amber-600 shrink-0" />
                            ) : completionProofStatus === "REJECTED" ? (
                              <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                            ) : (
                              <Clock className="h-4 w-4 text-slate-400 shrink-0" />
                            )}
                            <span>
                              {completionProofStatus === "PENDING"
                                ? "Completion proof submitted and awaiting admin verification"
                                : completionProofStatus === "REJECTED"
                                ? "Completion proof was rejected — waiting for provider resubmission"
                                : "Waiting for provider to complete project work and submit proof"}
                            </span>
                          </div>
                          {item.executionDetails?.completionSubmittedAt && (
                            <p className="text-slate-600">
                              Submitted:{" "}
                              {formatDate(
                                item.executionDetails.completionSubmittedAt
                              )}{" "}
                              ({item.executionDetails.completionProofs?.length ?? 0}{" "}
                              proof photo
                              {(item.executionDetails.completionProofs?.length ??
                                0) === 1
                                ? ""
                                : "s"}
                              )
                            </p>
                          )}
                          {item.executionDetails?.completionDescription && (
                            <p className="text-slate-600 line-clamp-2">
                              Remarks: {item.executionDetails.completionDescription}
                            </p>
                          )}
                          {completionProofStatus === "REJECTED" &&
                            item.executionDetails?.completionRejectionReason && (
                              <p className="text-red-700 font-medium">
                                Rejection reason:{" "}
                                {item.executionDetails.completionRejectionReason}
                              </p>
                            )}
                        </div>

                        <Link
                          to={`/admin/issues/${item.id}`}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold shrink-0 transition-colors ${
                            completionProofStatus === "PENDING"
                              ? "bg-amber-600 text-white hover:bg-amber-700"
                              : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <span>
                            {completionProofStatus === "PENDING"
                              ? "Review Completion Proof"
                              : "Open Completion Workflow"}
                          </span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </div>

                      <ReleaseIssueAccordionDetails
                        item={item}
                        showFinancialBreakdown={true}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {totalPages > 1 && (
            <AdminPagination
              currentPage={page}
              totalPages={totalPages}
              totalItems={totalItems}
              startIndex={(page - 1) * PAGE_SIZE}
              endIndex={Math.min(page * PAGE_SIZE, totalItems)}
              onPageChange={setPage}
            />
          )}
        </div>
      )}

      {reviewModalTarget && (
        <PostponementDecisionModal
          isOpen={Boolean(reviewModalTarget)}
          issueTitle={reviewModalTarget.item.title}
          decision={reviewModalTarget.decision}
          isSubmitting={isReviewingPostponement}
          errorMessage={postponementReviewError}
          onConfirm={handleConfirmPostponementDecision}
          onClose={() => {
            if (!isReviewingPostponement) setReviewModalTarget(null);
          }}
        />
      )}
    </div>
  );
};
