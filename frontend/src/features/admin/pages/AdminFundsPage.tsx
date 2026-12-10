import React, { useState, useEffect, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import {
  Eye,
  ChevronRight,
  Info,
  MapPin,
  RefreshCw,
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
import { IssueFundsDrawer } from "../components/IssueFundsDrawer";
import {
  adminFundsService,
  type JanFixFundsIssueGroup,
  type JanFixFundsSummary,
} from "../services/adminFundsService";

const PAGE_SIZE = 10;

export const AdminFundsPage: React.FC = () => {
  const [summary, setSummary] = useState<JanFixFundsSummary | null>(null);
  const [issues, setIssues] = useState<JanFixFundsIssueGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [selectedIssue, setSelectedIssue] =
    useState<JanFixFundsIssueGroup | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchFundsData = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    try {
      setLoading(true);
      setError(null);

      const [summaryData, issuesData] = await Promise.all([
        adminFundsService.getSummary(controller.signal),
        adminFundsService.getIssueGroups(
          {
            page,
            pageSize: PAGE_SIZE,
            search: debouncedSearch || undefined,
          },
          controller.signal
        ),
      ]);

      if (seqRef.current === seq) {
        setSummary(summaryData);
        setIssues(issuesData.items);
        setTotalItems(issuesData.totalItems);
        setTotalPages(Math.max(1, issuesData.totalPages));
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError") return;
      if (seqRef.current !== seq) return;

      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to load JanFix Funds overview.";
      setError(msg);
      toast.error(msg);
    } finally {
      if (seqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [page, debouncedSearch]);

  useEffect(() => {
    fetchFundsData();
    return () => abortRef.current?.abort();
  }, [fetchFundsData]);

  const formatINR = (paise = 0) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(paise / 100);

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <AdminPageHeader
          title="JanFix Funds"
          description="Track contributions received and funds associated with JanFix civic projects."
          className="mb-0"
        />
        <button
          type="button"
          onClick={fetchFundsData}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Accounting Disclaimer */}
      <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 flex items-start gap-2.5 text-xs text-blue-900">
        <Info className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
        <span>
          This is the internal JanFix project-funds ledger recording confirmed Stripe contributions. It is not a live Stripe bank balance or payout account.
        </span>
      </div>

      {/* Summary Metrics */}
      {summary && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                Gross Contributions Received
              </p>
              <p className="text-xl font-bold text-emerald-700 mt-1 font-mono">
                {formatINR(summary.totalContributionCreditsPaise)}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {summary.totalSuccessfulContributions} contributions across {summary.fundedIssueCount} projects
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-2xs">
              <p className="text-[11px] font-medium text-emerald-800 uppercase tracking-wider">
                Platform Fee Collected (5%)
              </p>
              <p className="text-xl font-bold text-emerald-800 mt-1 font-mono">
                {formatINR(summary.platformFeeCollectedPaise)}
              </p>
              <p className="text-[11px] text-emerald-700 mt-1">
                Potential from active fundraising: {formatINR(summary.potentialPlatformFeePaise)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                Provider Budget (Fully Funded)
              </p>
              <p className="text-xl font-bold text-slate-900 mt-1 font-mono">
                {formatINR(summary.fundedProviderBudgetPaise)}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Allocated from goal-reached projects
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                Provider Releases Credited
              </p>
              <p className="text-xl font-bold text-slate-900 mt-1 font-mono">
                {formatINR(
                  summary.operationalSupportCreditedPaise +
                    summary.completionReleaseCreditedPaise
                )}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Op: {formatINR(summary.operationalSupportCreditedPaise)} • Final:{" "}
                {formatINR(summary.completionReleaseCreditedPaise)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Search */}
      <div className="max-w-md">
        <AdminSearchBar
          value={searchInput}
          onChange={setSearchInput}
          placeholder="Search projects by title or locality..."
        />
      </div>

      {/* Issue Groups (Compact Chips / List Rows) */}
      {loading && issues.length === 0 ? (
        <AdminLoadingState message="Loading JanFix Funds ledger..." />
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50/40">
          <AdminErrorState message={error} />
          <div className="px-6 pb-4">
            <button
              type="button"
              onClick={fetchFundsData}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              Retry
            </button>
          </div>
        </div>
      ) : issues.length === 0 ? (
        <AdminEmptyState message="No community-funded projects found." />
      ) : (
        <div className="space-y-3">
          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
            {issues.map((issue) => {
              const isOpen = selectedIssue?.id === issue.id;
              return (
                <div
                  key={issue.id}
                  className={`px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition-colors ${
                    isOpen ? "bg-emerald-50/50" : "hover:bg-slate-50/70"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIssue(isOpen ? null : issue)
                    }
                    aria-expanded={isOpen}
                    className="flex items-center gap-3 text-left min-w-0 flex-1 cursor-pointer"
                  >
                    {issue.imageUrl ? (
                      <img
                        src={issue.imageUrl}
                        alt={issue.title}
                        className="h-10 w-10 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="h-10 w-10 rounded-lg bg-slate-100 border border-slate-200 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {issue.title}
                        </span>
                        <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {issue.status}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-0.5">
                        {issue.categoryName && <span>{issue.categoryName}</span>}
                        {issue.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            <span>{issue.location}</span>
                          </span>
                        )}
                        <span>
                          {issue.successfulContributions} contributions
                        </span>
                        <span>•</span>
                        <span>
                          Budget: {formatINR(issue.providerBudgetPaise)} • Fee: {formatINR(issue.platformFeePaise)}
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                    <div className="text-right text-xs">
                      <p className="font-bold text-emerald-700 font-mono">
                        {formatINR(issue.amountRaisedPaise)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        of {formatINR(issue.fundingTargetPaise)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <Link
                        to={`/admin/issues/${issue.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>View Issue</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedIssue(isOpen ? null : issue)
                        }
                        aria-label={`Open transactions for ${issue.title}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                      >
                        <span>Ledger</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {totalPages > 1 && (
            <AdminPagination
              currentPage={page}
              totalPages={totalPages}
              totalItems={totalItems}
              startIndex={(page - 1) * PAGE_SIZE + 1}
              endIndex={Math.min(page * PAGE_SIZE, totalItems)}
              onPageChange={setPage}
            />
          )}
        </div>
      )}

      <IssueFundsDrawer
        issue={selectedIssue}
        onClose={() => setSelectedIssue(null)}
      />
    </div>
  );
};
