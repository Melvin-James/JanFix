import React, { useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ChevronDown,
  ChevronUp,
  MapPin,
  Calendar,
  UserCheck,
  Clock,
  Wallet,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  AdminSearchBar,
  AdminPagination,
  AdminLoadingState,
  AdminErrorState,
  AdminEmptyState,
  ConfirmationModal,
} from "../index";
import { StatusBadge } from "../../../../components/UI/StatusBadge";
import {
  adminExecutionService,
  type AdminFundReleaseItem,
} from "../../services/adminExecutionService";
import { formatDate, formatDateOnly } from "../../../../utils/date";
import { formatPaiseToINR } from "../../utils/currency";
import { ReleaseIssueAccordionDetails } from "./ReleaseIssueAccordionDetails";

const PAGE_SIZE = 10;

interface ReadyToReleaseTabProps {
  refreshSignal?: number;
  onReleaseSuccess: () => void;
}

function isEligibleForOperationalRelease(item: AdminFundReleaseItem): boolean {
  const snapshot = item.fundingSnapshot;
  return (
    item.status === "GOAL_REACHED" &&
    snapshot?.fundingType === "COMMUNITY_FUNDING" &&
    Boolean(item.selectedProposalId || item.selectedProposal) &&
    Boolean(item.selectedProvider) &&
    Boolean(item.executionDetails?.expectedStartDate) &&
    !snapshot?.operationalSupportReleasedAt &&
    typeof snapshot?.operationalSupportPaise === "number" &&
    snapshot.operationalSupportPaise > 0
  );
}

export const ReadyToReleaseTab: React.FC<ReadyToReleaseTabProps> = ({
  refreshSignal = 0,
  onReleaseSuccess,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialIssueId = searchParams.get("issueId");

  const [items, setItems] = useState<AdminFundReleaseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [expandedIssueId, setExpandedIssueId] = useState<string | null>(
    initialIssueId
  );

  const [confirmTarget, setConfirmTarget] =
    useState<AdminFundReleaseItem | null>(null);
  const [isReleasing, setIsReleasing] = useState(false);
  const [releaseError, setReleaseError] = useState<string>("");

  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (initialIssueId) {
      setExpandedIssueId(initialIssueId);
    }
  }, [initialIssueId]);

  const fetchReadyToRelease = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    try {
      setLoading(true);
      setError(null);

      const data = await adminExecutionService.getReadyToRelease(
        {
          page,
          pageSize: PAGE_SIZE,
          search: debouncedSearch || undefined,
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
          "Failed to load projects ready for operational support release."
      );
    } finally {
      if (seqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [page, debouncedSearch]);

  useEffect(() => {
    fetchReadyToRelease();
    return () => abortRef.current?.abort();
  }, [fetchReadyToRelease, refreshSignal]);

  const handleToggleExpand = (issueId: string) => {
    setExpandedIssueId((prev) => {
      const next = prev === issueId ? null : issueId;
      if (searchParams.has("issueId")) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete("issueId");
        setSearchParams(nextParams, { replace: true });
      }
      return next;
    });
  };

  const handleOpenConfirm = (item: AdminFundReleaseItem) => {
    setReleaseError("");
    setConfirmTarget(item);
  };

  const handleConfirmRelease = async () => {
    if (!confirmTarget || isReleasing) return;

    try {
      setIsReleasing(true);
      setReleaseError("");
      await adminExecutionService.releaseOperationalSupport(confirmTarget.id);

      toast.success(
        "Operational support successfully credited to the provider's wallet."
      );
      const releasedId = confirmTarget.id;
      setConfirmTarget(null);
      setExpandedIssueId((prev) => (prev === releasedId ? null : prev));
      setItems((prev) => prev.filter((item) => item.id !== releasedId));
      onReleaseSuccess();
      await fetchReadyToRelease();
    } catch (err: unknown) {
      const axiosErr = err as {
        response?: { status?: number; data?: { message?: string } };
      };
      const status = axiosErr?.response?.status;
      const msg =
        axiosErr?.response?.data?.message ||
        "Failed to release operational support.";

      setReleaseError(msg);
      toast.error(msg);

      if (status === 409 || status === 400 || status === 404) {
        onReleaseSuccess();
        void fetchReadyToRelease();
      }
    } finally {
      setIsReleasing(false);
    }
  };

  const confirmProviderName =
    confirmTarget?.selectedProvider?.displayName ||
    confirmTarget?.selectedProvider?.organizationName ||
    confirmTarget?.selectedProvider?.fullName ||
    "Selected Provider";
  const confirmAmountPaise =
    confirmTarget?.fundingSnapshot?.operationalSupportPaise ?? 0;
  const confirmPercent =
    confirmTarget?.fundingSnapshot?.operationalSupportPercent ?? 0;

  return (
    <div className="space-y-4">
      <div className="max-w-md">
        <AdminSearchBar
          value={searchInput}
          onChange={setSearchInput}
          placeholder="Search by issue title, location, or provider..."
        />
      </div>

      {loading && items.length === 0 ? (
        <AdminLoadingState message="Loading projects ready for operational support release..." />
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50/40">
          <AdminErrorState message={error} />
          <div className="px-6 pb-4">
            <button
              type="button"
              onClick={fetchReadyToRelease}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Retry
            </button>
          </div>
        </div>
      ) : items.length === 0 ? (
        <AdminEmptyState
          message={
            debouncedSearch
              ? "No ready-to-release projects match your search."
              : "No projects are currently ready for operational support release."
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white overflow-hidden">
            {items.map((item) => {
              const isExpanded = expandedIssueId === item.id;
              const eligible = isEligibleForOperationalRelease(item);
              const providerName =
                item.selectedProvider?.displayName ||
                item.selectedProvider?.organizationName ||
                item.selectedProvider?.fullName ||
                "Selected Provider";
              const expectedStartDate =
                item.executionDetails?.expectedStartDate;
              const submittedAt =
                item.executionDetails?.expectedStartDateSubmittedAt;
              const opPaise =
                item.fundingSnapshot?.operationalSupportPaise ?? 0;
              const locality =
                item.location?.locality ||
                item.location?.city ||
                item.location?.address;

              return (
                <div key={item.id} className="bg-white">
                  <button
                    type="button"
                    onClick={() => handleToggleExpand(item.id)}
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
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        {item.categoryName && <span>{item.categoryName}</span>}
                        {locality && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3 shrink-0" />
                            <span className="truncate max-w-[200px]">
                              {locality}
                            </span>
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                          <UserCheck className="h-3 w-3 text-emerald-600 shrink-0" />
                          <span>{providerName}</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 shrink-0">
                      {expectedStartDate && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-800">
                          <Calendar className="h-3 w-3 text-indigo-600" />
                          <span>Start: {formatDateOnly(expectedStartDate)}</span>
                        </span>
                      )}

                      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold font-mono text-emerald-800">
                        {formatPaiseToINR(opPaise)}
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
                      <div className="rounded-lg border border-slate-200 bg-white px-4 py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs flex-1">
                          <div>
                            <p className="text-slate-500 flex items-center gap-1">
                              <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                              <span>Expected Start Date</span>
                            </p>
                            <p className="mt-0.5 font-semibold text-slate-900">
                              {expectedStartDate
                                ? `${formatDateOnly(expectedStartDate)}${
                                    item.selectedProposal?.executionRoadmap?.[0]?.startTime
                                      ? ` at ${item.selectedProposal.executionRoadmap[0].startTime} IST`
                                      : ""
                                  }`
                                : "—"}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-500 flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5 text-slate-400" />
                              <span>Date Submitted</span>
                            </p>
                            <p className="mt-0.5 font-semibold text-slate-900">
                              {submittedAt ? formatDate(submittedAt) : "—"}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-500 flex items-center gap-1">
                              <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                              <span>Operational Support Allocation</span>
                            </p>
                            <p className="mt-0.5 font-bold font-mono text-emerald-700">
                              {formatPaiseToINR(opPaise)} (
                              {item.fundingSnapshot?.operationalSupportPercent ?? 0}
                              %)
                            </p>
                          </div>
                        </div>

                        {eligible && (
                          <div className="flex flex-col items-start md:items-end gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOpenConfirm(item)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 transition-colors cursor-pointer"
                            >
                              <Wallet className="h-3.5 w-3.5" />
                              <span>Release Operational Support</span>
                            </button>
                            <span className="text-[11px] text-slate-500">
                              Credits provider&apos;s internal JanFix wallet
                            </span>
                          </div>
                        )}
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

      <ConfirmationModal
        isOpen={Boolean(confirmTarget)}
        title="Release Operational Support"
        message={
          confirmTarget
            ? `You are about to credit ${formatPaiseToINR(confirmAmountPaise)} to ${confirmProviderName}'s JanFix wallet for the project "${confirmTarget.title}". This allocation will be recorded in the provider's wallet transaction history.`
            : ""
        }
        confirmLabel="Confirm Release"
        cancelLabel="Cancel"
        loadingLabel="Releasing..."
        variant="primary"
        isLoading={isReleasing}
        errorMessage={releaseError}
        onConfirm={handleConfirmRelease}
        onClose={() => {
          if (!isReleasing) {
            setConfirmTarget(null);
            setReleaseError("");
          }
        }}
      >
        {confirmTarget && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs">
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Issue title</span>
              <span className="font-semibold text-slate-900 text-right">
                {confirmTarget.title}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Provider name</span>
              <span className="font-semibold text-slate-900 text-right">
                {confirmProviderName}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Operational support %</span>
              <span className="font-mono font-semibold text-slate-900">
                {confirmPercent}%
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Exact wallet credit</span>
              <span className="font-mono font-bold text-emerald-700">
                {formatPaiseToINR(confirmAmountPaise)}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Current status</span>
              <span className="font-semibold text-slate-900">
                {confirmTarget.status}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Expected work-start date</span>
              <span className="font-semibold text-slate-900">
                {confirmTarget.executionDetails?.expectedStartDate
                  ? formatDateOnly(
                      confirmTarget.executionDetails.expectedStartDate
                    )
                  : "—"}
              </span>
            </div>
          </div>
        )}
      </ConfirmationModal>
    </div>
  );
};
