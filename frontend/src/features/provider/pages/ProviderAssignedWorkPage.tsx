import React, { useEffect, useState, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Briefcase, MapPin, Calendar, CalendarPlus, CheckCircle2, Clock, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import ProviderLayout from "../components/workspace/ProviderLayout";
import { StatusBadge } from "../../../components/UI/StatusBadge";
import { SearchBar } from "../../../components/UI/SearchBar";
import { FilterSelect } from "../../../components/UI/FilterSelect";
import { ProviderExecutionModal } from "../components/workspace/ProviderExecutionModal";
import { UpdateCompletionModal } from "../components/workspace/UpdateCompletionModal";
import { ExpectedStartDateModal } from "../components/workspace/ExpectedStartDateModal";
import {
  providerExecutionService,
  type AssignedWorkIssueItem,
} from "../services/providerExecutionService";
import type { Issue } from "../../issues/types/issue";
import {
  formatScheduledDateTime,
  isCompletionEligible,
  resolveScheduledCompletionMs,
} from "../../../utils/date";

const VALID_ASSIGNED_EXECUTION_FILTERS = new Set([
  "ALL",
  "UPCOMING",
  "POSTPONEMENT_REQUESTED",
  "POSTPONED",
  "RESCHEDULED",
  "DELAYED",
  "ONGOING",
]);

function parseAssignedExecutionStatus(raw: string | null): string {
  const upper = raw?.trim().toUpperCase();
  if (upper && VALID_ASSIGNED_EXECUTION_FILTERS.has(upper)) {
    return upper;
  }
  return "ALL";
}

export const ProviderAssignedWorkPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [issues, setIssues] = useState<AssignedWorkIssueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [executionStatusFilter, setExecutionStatusFilter] = useState(() =>
    parseAssignedExecutionStatus(searchParams.get("executionStatus"))
  );
  const [executionTarget, setExecutionTarget] = useState<AssignedWorkIssueItem | null>(null);
  const [completionTarget, setCompletionTarget] = useState<AssignedWorkIssueItem | null>(null);
  const [startDateTarget, setStartDateTarget] = useState<AssignedWorkIssueItem | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const parsed = parseAssignedExecutionStatus(searchParams.get("executionStatus"));
    setExecutionStatusFilter((prev) => {
      if (prev === parsed) return prev;
      setPage(1);
      return parsed;
    });
  }, [searchParams]);

  const handleExecutionStatusChange = (val: string) => {
    const parsed = parseAssignedExecutionStatus(val);
    setExecutionStatusFilter(parsed);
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
    const syncNow = () => setNowMs(Date.now());
    const completionBoundaries = issues
      .map((item) => resolveScheduledCompletionMs(item))
      .filter((ms): ms is number => ms !== null && ms > Date.now());
    const nextBoundary =
      completionBoundaries.length > 0 ? Math.min(...completionBoundaries) : null;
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
  }, [issues]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchAssigned = useCallback(async (targetPage: number) => {
    try {
      setLoading(true);
      const data = await providerExecutionService.getAssignedWork(targetPage, 10, {
        executionStatus: executionStatusFilter,
        search: debouncedSearch || undefined,
      });
      setIssues(data.issues);
      setTotalPages(Math.max(1, data.totalPages));
    } catch {
      toast.error("Failed to load assigned work.");
    } finally {
      setLoading(false);
    }
  }, [executionStatusFilter, debouncedSearch]);

  useEffect(() => {
    fetchAssigned(page);
  }, [fetchAssigned, page]);

  const handleIssueUpdated = (updated: Issue) => {
    setIssues((prev) =>
      prev.map((item) =>
        item.id === updated.id
          ? {
              ...item,
              status: updated.status,
              executionDetails: updated.executionDetails ?? item.executionDetails,
            }
          : item
      )
    );
    setExecutionTarget((prev) =>
      prev && prev.id === updated.id
        ? {
            ...prev,
            status: updated.status,
            executionDetails: updated.executionDetails ?? prev.executionDetails,
          }
        : prev
    );
  };

  const formatINR = (paise = 0) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(paise / 100);

  return (
    <ProviderLayout>
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Briefcase className="h-5 w-5 text-emerald-600" />
            <span>Assigned Work</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Active community-funded projects and approved NGO own-funded work ready for execution tracking.
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
        <div className="flex-1 max-w-md">
          <SearchBar
            value={searchInput}
            onChange={setSearchInput}
            placeholder="Search assigned work by title or location..."
          />
        </div>
        <FilterSelect
          value={executionStatusFilter}
          onChange={handleExecutionStatusChange}
          options={[
            { value: "ALL", label: "All Execution States" },
            { value: "UPCOMING", label: "Upcoming" },
            { value: "POSTPONEMENT_REQUESTED", label: "Postponement Requested" },
            { value: "POSTPONED", label: "Postponed" },
            { value: "RESCHEDULED", label: "Rescheduled" },
            { value: "DELAYED", label: "Delayed" },
            { value: "ONGOING", label: "Ongoing" },
          ]}
        />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
        </div>
      ) : issues.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          {debouncedSearch || executionStatusFilter !== "ALL"
            ? "No assigned work matches the selected filters."
            : "No active assigned work yet. Once operational support is released or an NGO own-funded project receives authority approval, it will appear here."}
        </div>
      ) : (
        <div className="grid gap-4">
          {issues.map((issue) => {
            const completionMs = resolveScheduledCompletionMs(issue);
            const eligibleForCompletion = isCompletionEligible(issue, nowMs);
            return (
              <div
                key={issue.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <StatusBadge status={issue.status} className="text-[11px] py-0.5" />
                      {issue.executionDetails?.executionStatus && (
                        <StatusBadge
                          status={issue.executionDetails.executionStatus}
                          className="text-[11px] py-0.5"
                        />
                      )}
                      {issue.categoryName && (
                        <span className="text-xs text-slate-500">{issue.categoryName}</span>
                      )}
                    </div>
                    <Link
                      to={`/provider/issues/${issue.id}`}
                      className="block text-base font-semibold text-slate-900 hover:text-emerald-700 transition-colors"
                    >
                      {issue.title}
                    </Link>
                    {issue.location?.city && (
                      <p className="text-xs text-slate-500 flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        <span>{issue.location.address || issue.location.city}</span>
                      </p>
                    )}
                    <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-600">
                      {issue.fundingSnapshot?.fundingType === "NGO_OWN_FUNDING" ? (
                        <span>
                          Funding:{" "}
                          <strong className="text-emerald-700">NGO Self-Funded</strong>
                        </span>
                      ) : (
                        <>
                          <span>
                            Budget:{" "}
                            <strong className="text-slate-900">
                              {formatINR(issue.fundingSnapshot?.providerBudgetPaise)}
                            </strong>
                          </span>
                          <span>
                            Operational Released:{" "}
                            <strong className="text-emerald-700">
                              {formatINR(issue.fundingSnapshot?.operationalSupportPaise)}
                            </strong>
                          </span>
                        </>
                      )}
                      {issue.executionDetails?.activeSchedule?.scheduledStartAt && (
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                          Active Start:{" "}
                          <strong>
                            {formatScheduledDateTime(
                              issue.executionDetails.activeSchedule.scheduledStartAt,
                              issue.executionDetails.activeSchedule.timezone
                            )}
                          </strong>
                        </span>
                      )}
                      {completionMs !== null && (
                        <span className="flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          Scheduled End:{" "}
                          <strong>
                            {formatScheduledDateTime(
                              new Date(completionMs).toISOString(),
                              issue.executionDetails?.activeSchedule?.timezone
                            )}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {issue.fundingSnapshot?.fundingType === "NGO_OWN_FUNDING" &&
                      !issue.executionDetails?.activeSchedule?.scheduledStartAt &&
                      !issue.executionDetails?.actualStartedAt &&
                      (!issue.executionDetails?.executionStatus ||
                        issue.executionDetails.executionStatus === "UPCOMING") && (
                        <button
                          type="button"
                          onClick={() => setStartDateTarget(issue)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer"
                        >
                          <CalendarPlus className="h-3.5 w-3.5" />
                          <span>Set Expected Start Date</span>
                        </button>
                      )}

                    <button
                      type="button"
                      onClick={() => setExecutionTarget(issue)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <Calendar className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Execution Schedule &amp; Actions</span>
                    </button>

                    {eligibleForCompletion && (
                      <button
                        type="button"
                        onClick={() => setCompletionTarget(issue)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Update completion</span>
                      </button>
                    )}

                    {issue.executionDetails?.completionStatus === "PENDING" && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                        <Clock className="h-3.5 w-3.5 text-amber-600" />
                        <span>Pending Review</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {executionTarget && (
        <ProviderExecutionModal
          isOpen={Boolean(executionTarget)}
          issue={executionTarget}
          onClose={() => setExecutionTarget(null)}
          onIssueUpdated={handleIssueUpdated}
        />
      )}

      {completionTarget && (
        <UpdateCompletionModal
          isOpen={Boolean(completionTarget)}
          issue={completionTarget}
          onClose={() => setCompletionTarget(null)}
          onSuccess={handleIssueUpdated}
        />
      )}

      {startDateTarget && (
        <ExpectedStartDateModal
          isOpen={Boolean(startDateTarget)}
          issueId={startDateTarget.id}
          issueTitle={startDateTarget.title}
          initialDate={startDateTarget.executionDetails?.expectedStartDate}
          fundingType={
            startDateTarget.fundingSnapshot?.fundingType ?? "NGO_OWN_FUNDING"
          }
          onClose={() => setStartDateTarget(null)}
          onSuccess={handleIssueUpdated}
        />
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50"
          >
            Previous
          </button>
          <span className="text-xs text-slate-500">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50"
          >
            Next
          </button>
        </div>
      )}
    </div>
    </ProviderLayout>
  );
};
