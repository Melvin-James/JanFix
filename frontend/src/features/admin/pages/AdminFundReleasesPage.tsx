import React, { useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ChevronDown,
  ChevronUp,
  MapPin,
  Calendar,
  UserCheck,
  Clock,
  Lock,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  AdminPageHeader,
  AdminSearchBar,
  AdminPagination,
  AdminLoadingState,
  AdminErrorState,
  AdminEmptyState,
} from "../components";
import { StatusBadge } from "../../../components/UI/StatusBadge";
import { IssueDetailsContent } from "../../issues/components/IssueDetailsContent";
import {
  adminExecutionService,
  type AdminFundReleaseItem,
} from "../services/adminExecutionService";
import { formatDate, formatDateOnly } from "../../../utils/date";

const PAGE_SIZE = 10;

export const AdminFundReleasesPage: React.FC = () => {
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

  const fetchFundReleases = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    try {
      setLoading(true);
      setError(null);

      const data = await adminExecutionService.getFundReleases(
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
          "Failed to load projects awaiting operational support release."
      );
    } finally {
      if (seqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [page, debouncedSearch]);

  useEffect(() => {
    fetchFundReleases();
    return () => abortRef.current?.abort();
  }, [fetchFundReleases]);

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

  return (
    <div className="p-6 space-y-6">
      <AdminPageHeader
        title="Fund Releases"
        description="Review fully funded projects with submitted expected work-start dates that are ready for initial operational support release."
      />

      <div className="max-w-md">
        <AdminSearchBar
          value={searchInput}
          onChange={setSearchInput}
          placeholder="Search by issue title or location..."
        />
      </div>

      {loading && items.length === 0 ? (
        <AdminLoadingState message="Loading projects ready for fund release..." />
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50/40">
          <AdminErrorState message={error} />
          <div className="px-6 pb-4">
            <button
              type="button"
              onClick={fetchFundReleases}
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
              ? "No fund release projects match your search."
              : "No projects are currently awaiting operational support release."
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
              const expectedStartDate =
                item.executionDetails?.expectedStartDate;
              const submittedAt =
                item.executionDetails?.expectedStartDateSubmittedAt;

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
                        {(item.location?.city || item.location?.address) && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3 shrink-0" />
                            <span className="truncate max-w-[220px]">
                              {item.location.city || item.location.address}
                            </span>
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                          <UserCheck className="h-3 w-3 text-emerald-600 shrink-0" />
                          <span>{providerName}</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0">
                      {expectedStartDate && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-800">
                          <Calendar className="h-3 w-3 text-indigo-600" />
                          <span>Start: {formatDateOnly(expectedStartDate)}</span>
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
                    <div className="border-t border-slate-200 bg-slate-50/50 p-4 sm:p-5 space-y-5">
                      {/* Execution Readiness & Deferred Release Strip */}
                      <div className="rounded-lg border border-slate-200 bg-white px-4 py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs flex-1">
                          <div>
                            <p className="text-slate-500 flex items-center gap-1">
                              <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                              <span>Expected Start Date</span>
                            </p>
                            <p className="mt-0.5 font-semibold text-slate-900">
                              {expectedStartDate
                                ? formatDateOnly(expectedStartDate)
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
                              <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                              <span>Selected Provider</span>
                            </p>
                            <p className="mt-0.5 font-semibold text-slate-900">
                              {providerName}
                              {item.selectedProvider?.organizationName &&
                              item.selectedProvider.organizationName !==
                                providerName
                                ? ` (${item.selectedProvider.organizationName})`
                                : ""}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-col items-start md:items-end gap-1 shrink-0">
                          <button
                            type="button"
                            disabled
                            aria-disabled="true"
                            title="Operational support release will be enabled in the next implementation phase."
                            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-200 px-4 py-2 text-xs font-semibold text-slate-500 cursor-not-allowed"
                          >
                            <Lock className="h-3.5 w-3.5" />
                            <span>Release Operational Support</span>
                          </button>
                          <span className="text-[11px] text-slate-500">
                            Will be enabled in the next implementation phase
                          </span>
                        </div>
                      </div>

                      <IssueDetailsContent
                        issue={item}
                        showCommunityContributors={false}
                        showJoinActivity={false}
                        showProjectBanner={false}
                        showReleaseBreakdown={true}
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

export default AdminFundReleasesPage;
