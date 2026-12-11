import React, { useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Target,
  ChevronDown,
  ChevronUp,
  MapPin,
  Calendar,
  CheckCircle2,
  Clock,
} from "lucide-react";
import toast from "react-hot-toast";
import ProviderLayout from "../components/workspace/ProviderLayout";
import { SearchBar } from "../../../components/UI/SearchBar";
import { Pagination } from "../../../components/UI/Pagination";
import { LoadingState } from "../../../components/UI/LoadingState";
import { ErrorState } from "../../../components/UI/ErrorState";
import { EmptyState } from "../../../components/UI/EmptyState";
import { StatusBadge } from "../../../components/UI/StatusBadge";
import { IssueDetailsContent } from "../../issues/components/IssueDetailsContent";
import { ExpectedStartDateModal } from "../components/workspace/ExpectedStartDateModal";
import { providerExecutionService } from "../services/providerExecutionService";
import type { Issue } from "../../issues/types/issue";
import { formatDateOnly } from "../../../utils/date";

const PAGE_SIZE = 10;

export const ProviderGoalReachedPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialIssueId = searchParams.get("issueId");

  const [issues, setIssues] = useState<Issue[]>([]);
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
  const [modalIssue, setModalIssue] = useState<Issue | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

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

  const fetchGoalReached = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const seq = ++requestSeqRef.current;

    try {
      setLoading(true);
      setError(null);

      const data = await providerExecutionService.getGoalReachedProjects(
        {
          page,
          pageSize: PAGE_SIZE,
          search: debouncedSearch || undefined,
        },
        controller.signal
      );

      if (requestSeqRef.current === seq) {
        setIssues(data.issues);
        setTotalItems(data.pagination?.totalItems ?? data.issues.length);
        setTotalPages(Math.max(1, data.pagination?.totalPages ?? 1));
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError") return;
      if (requestSeqRef.current !== seq) return;

      const axiosErr = err as {
        response?: { status?: number; data?: { message?: string } };
      };
      if (axiosErr?.response?.status === 429) {
        toast.error("Too many requests. Please wait a moment and try again.");
      }
      setError(
        axiosErr?.response?.data?.message ||
          "Failed to load Goal Reached projects."
      );
    } finally {
      if (requestSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [page, debouncedSearch]);

  useEffect(() => {
    fetchGoalReached();
    return () => abortControllerRef.current?.abort();
  }, [fetchGoalReached]);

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

  const handleDateSaved = (updatedIssue: Issue) => {
    setIssues((prev) =>
      prev.map((item) =>
        item.id === updatedIssue.id
          ? {
              ...item,
              status: updatedIssue.status,
              executionDetails:
                updatedIssue.executionDetails ?? item.executionDetails,
            }
          : item
      )
    );
  };

  return (
    <ProviderLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Target className="h-5 w-5 text-emerald-600" />
              <span>Goal Reached</span>
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Community-funded projects that reached 100% of their funding target. Submit your expected work-start date so admins can prepare operational support release.
            </p>
          </div>
        </div>

        <div className="max-w-md">
          <SearchBar
            value={searchInput}
            onChange={setSearchInput}
            placeholder="Search projects by title or location..."
          />
        </div>

        {loading && issues.length === 0 ? (
          <LoadingState message="Loading goal reached projects..." />
        ) : error ? (
          <div className="rounded-xl border border-red-200 bg-red-50/40">
            <ErrorState message={error} />
            <div className="px-6 pb-4">
              <button
                type="button"
                onClick={fetchGoalReached}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                Retry
              </button>
            </div>
          </div>
        ) : issues.length === 0 ? (
          <EmptyState
            message={
              debouncedSearch
                ? "No goal-reached projects match your search."
                : "No projects have reached their funding goal yet."
            }
          />
        ) : (
          <div className="space-y-4">
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white overflow-hidden">
              {issues.map((issue) => {
                const isExpanded = expandedIssueId === issue.id;
                const savedStartDate = issue.executionDetails?.expectedStartDate;
                const hasDate = Boolean(savedStartDate);

                return (
                  <div key={issue.id} className="bg-white">
                    <button
                      type="button"
                      onClick={() => handleToggleExpand(issue.id)}
                      aria-expanded={isExpanded}
                      className={`w-full px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-left transition-colors cursor-pointer ${
                        isExpanded ? "bg-slate-50" : "hover:bg-slate-50/70"
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {issue.title}
                          </span>
                          <StatusBadge
                            status={issue.status}
                            className="text-[11px] py-0.5"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                          {issue.categoryName && <span>{issue.categoryName}</span>}
                          {(issue.location?.city || issue.location?.address) && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3 shrink-0" />
                              <span className="truncate max-w-[260px]">
                                {issue.location.city || issue.location.address}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        {hasDate ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
                            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                            <span>Submitted: {formatDateOnly(savedStartDate)}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                            <Clock className="h-3 w-3 text-amber-600" />
                            <span>Not submitted</span>
                          </span>
                        )}

                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                          <span>{isExpanded ? "Hide" : "Details"}</span>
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
                        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="space-y-0.5">
                            <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5 text-emerald-600" />
                              <span>Expected Work Start Date</span>
                            </p>
                            <p className="text-xs text-slate-600">
                              {hasDate
                                ? `Saved start date: ${formatDateOnly(savedStartDate)} (awaiting admin operational support release)`
                                : "No expected work-start date submitted yet. Please submit your target start date."}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => setModalIssue(issue)}
                            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors shrink-0 cursor-pointer"
                          >
                            <Calendar className="h-3.5 w-3.5" />
                            <span>
                              {hasDate
                                ? "Update Expected Start Date"
                                : "Submit Expected Start Date"}
                            </span>
                          </button>
                        </div>

                        <IssueDetailsContent
                          issue={issue}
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
              <Pagination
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

      {modalIssue && (
        <ExpectedStartDateModal
          isOpen={Boolean(modalIssue)}
          issueId={modalIssue.id}
          issueTitle={modalIssue.title}
          initialDate={modalIssue.executionDetails?.expectedStartDate}
          onClose={() => setModalIssue(null)}
          onSuccess={handleDateSaved}
        />
      )}
    </ProviderLayout>
  );
};

export default ProviderGoalReachedPage;
