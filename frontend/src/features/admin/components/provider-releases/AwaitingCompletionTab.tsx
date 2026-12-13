import React, { useState, useEffect, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import {
  ChevronDown,
  ChevronUp,
  UserCheck,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Wallet,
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
import {
  adminExecutionService,
  type AdminAwaitingCompletionItem,
} from "../../services/adminExecutionService";
import { formatDate, formatDateOnly } from "../../../../utils/date";
import { formatPaiseToINR } from "../../utils/currency";
import { ReleaseIssueAccordionDetails } from "./ReleaseIssueAccordionDetails";

const PAGE_SIZE = 10;

interface AwaitingCompletionTabProps {
  refreshSignal?: number;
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

export const AwaitingCompletionTab: React.FC<AwaitingCompletionTabProps> = ({
  refreshSignal = 0,
}) => {
  const [items, setItems] = useState<AdminAwaitingCompletionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [completionStatus, setCompletionStatus] = useState<
    "ALL" | "PENDING" | "REJECTED" | "NOT_SUBMITTED"
  >("ALL");
  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [expandedIssueId, setExpandedIssueId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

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
  }, [page, debouncedSearch, completionStatus]);

  useEffect(() => {
    fetchAwaitingCompletion();
    return () => abortRef.current?.abort();
  }, [fetchAwaitingCompletion, refreshSignal]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
        <div className="flex-1 max-w-md">
          <AdminSearchBar
            value={searchInput}
            onChange={setSearchInput}
            placeholder="Search by issue title, location, or provider..."
          />
        </div>
        <AdminFilterSelect
          value={completionStatus}
          onChange={(val) => {
            setCompletionStatus(
              val as "ALL" | "PENDING" | "REJECTED" | "NOT_SUBMITTED"
            );
            setPage(1);
          }}
          options={[
            { value: "ALL", label: "All Proof States" },
            { value: "PENDING", label: "Pending Review" },
            { value: "REJECTED", label: "Proof Rejected" },
            { value: "NOT_SUBMITTED", label: "Awaiting Submission" },
          ]}
        />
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
            debouncedSearch || completionStatus !== "ALL"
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
                        <CompletionProofStatusBadge
                          completionStatus={completionProofStatus}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                          <UserCheck className="h-3 w-3 text-emerald-600 shrink-0" />
                          <span>{providerName}</span>
                        </span>
                        {releasedAt && (
                          <span>
                            Op. released: {formatDateOnly(releasedAt)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 shrink-0">
                      <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-bold font-mono text-indigo-800">
                        {formatPaiseToINR(opPaise)} credited
                      </span>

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
                            <span>Expected Start Date</span>
                          </p>
                          <p className="mt-0.5 font-semibold text-slate-900">
                            {item.executionDetails?.expectedStartDate
                              ? formatDateOnly(
                                  item.executionDetails.expectedStartDate
                                )
                              : "—"}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Pending Final Release</p>
                          <p className="mt-0.5 font-bold font-mono text-slate-900">
                            {formatPaiseToINR(
                              item.fundingSnapshot?.finalReleasePaise ?? 0
                            )}{" "}
                            ({item.fundingSnapshot?.finalReleasePercent ?? 0}%)
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Credited upon completion approval
                          </p>
                        </div>
                      </div>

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
    </div>
  );
};
