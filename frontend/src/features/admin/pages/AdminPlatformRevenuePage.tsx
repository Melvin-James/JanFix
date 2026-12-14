import React, { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, Info, AlertTriangle, TrendingUp, Wallet, ShieldAlert } from "lucide-react";
import toast from "react-hot-toast";
import {
  AdminPageHeader,
  AdminCard,
  AdminSearchBar,
  AdminFilterSelect,
  AdminFilterBar,
  AdminTable,
  AdminPagination,
  AdminLoadingState,
  AdminErrorState,
  AdminEmptyState,
} from "../components";
import { StatusBadge } from "../../../components/UI/StatusBadge";
import { adminRevenueService } from "../services/adminRevenueService";
import type {
  AdminPlatformRevenueOverview,
  AdminProviderFinanceOverviewItem,
  AdminRevenueIssueItem,
  FeeRecognitionStatus,
  RevenueRangePreset,
  ReversalStatus,
} from "../types/adminRevenueTypes";
import { RevenueTrendChart } from "../components/revenue/RevenueTrendChart";
import { IssueRevenueDrawer } from "../components/revenue/IssueRevenueDrawer";
import { AdminProviderFinanceDrawer } from "../components/revenue/AdminProviderFinanceDrawer";
import { formatPaiseToINR } from "../../../utils/currency";
import { formatScheduledDateTime } from "../../../utils/date";
import type { IssueStatus } from "../../issues/types/issue";

const PAGE_SIZE = 10;

type ActiveTab = "ISSUES" | "PROVIDERS";

const RANGE_OPTIONS = [
  { value: "ALL_TIME", label: "All Time" },
  { value: "THIS_MONTH", label: "This Month" },
  { value: "LAST_MONTH", label: "Last Month" },
  { value: "LAST_3_MONTHS", label: "Last 3 Months" },
  { value: "THIS_YEAR", label: "This Year" },
  { value: "CUSTOM", label: "Custom Date Range" },
];

const FUNDING_TYPE_OPTIONS = [
  { value: "ALL", label: "All Funding Types" },
  { value: "COMMUNITY_FUNDING", label: "Community Funded" },
  { value: "NGO_OWN_FUNDING", label: "NGO Own Funded" },
];

const RECOGNITION_OPTIONS = [
  { value: "ALL", label: "All Recognition States" },
  { value: "EARNED", label: "Earned" },
  { value: "POTENTIAL", label: "Potential" },
  { value: "NOT_APPLICABLE", label: "Not Applicable (NGO)" },
];

const REVERSAL_OPTIONS = [
  { value: "ALL", label: "All Reversal States" },
  { value: "NONE", label: "No Fee Reversal" },
  { value: "REVERSED", label: "Recorded Fee Reversal" },
];

const ISSUE_STATUS_OPTIONS = [
  { value: "ALL", label: "All Issue Statuses" },
  { value: "FUNDRAISING", label: "Fundraising" },
  { value: "GOAL_REACHED", label: "Goal Reached" },
  { value: "PLANNED", label: "Planned" },
  { value: "ONGOING", label: "Ongoing (Legacy)" },
  { value: "COMPLETED", label: "Completed (Legacy)" },
  { value: "RESOLVED", label: "Resolved" },
];

function getRecognitionBadge(status: FeeRecognitionStatus) {
  if (status === "EARNED") return { label: "EARNED", variant: "emerald" as const };
  if (status === "POTENTIAL") return { label: "POTENTIAL", variant: "amber" as const };
  return { label: "NOT APPLICABLE", variant: "slate" as const };
}

export const AdminPlatformRevenuePage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ActiveTab>("ISSUES");

  // Shared overview + filter controls (Asia/Kolkata server-side boundaries)
  const [rangePreset, setRangePreset] = useState<RevenueRangePreset>("ALL_TIME");
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [fundingType, setFundingType] = useState<"ALL" | "COMMUNITY_FUNDING" | "NGO_OWN_FUNDING">("ALL");

  // Overview state
  const [overview, setOverview] = useState<AdminPlatformRevenueOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  // Issue-wise table state
  const [issueSearchInput, setIssueSearchInput] = useState("");
  const [issueDebouncedSearch, setIssueDebouncedSearch] = useState("");
  const [issueStatusFilter, setIssueStatusFilter] = useState<IssueStatus | "ALL">("ALL");
  const [recognitionFilter, setRecognitionFilter] = useState<FeeRecognitionStatus | "ALL">("ALL");
  const [reversalFilter, setReversalFilter] = useState<ReversalStatus | "ALL">("ALL");
  const [issuesPage, setIssuesPage] = useState(1);
  const [issues, setIssues] = useState<AdminRevenueIssueItem[]>([]);
  const [issuesTotalItems, setIssuesTotalItems] = useState(0);
  const [issuesTotalPages, setIssuesTotalPages] = useState(1);
  const [issuesLoading, setIssuesLoading] = useState(true);
  const [issuesError, setIssuesError] = useState<string | null>(null);

  // Provider overview table state
  const [providerSearchInput, setProviderSearchInput] = useState("");
  const [providerDebouncedSearch, setProviderDebouncedSearch] = useState("");
  const [providersPage, setProvidersPage] = useState(1);
  const [providers, setProviders] = useState<AdminProviderFinanceOverviewItem[]>([]);
  const [providersTotalItems, setProvidersTotalItems] = useState(0);
  const [providersTotalPages, setProvidersTotalPages] = useState(1);
  const [providersLoading, setProvidersLoading] = useState(false);
  const [providersError, setProvidersError] = useState<string | null>(null);

  // Drill-down drawers
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [selectedProviderUserId, setSelectedProviderUserId] = useState<string | null>(null);

  const overviewAbortRef = useRef<AbortController | null>(null);
  const overviewSeqRef = useRef(0);
  const issuesAbortRef = useRef<AbortController | null>(null);
  const issuesSeqRef = useRef(0);
  const providersAbortRef = useRef<AbortController | null>(null);
  const providersSeqRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIssueDebouncedSearch(issueSearchInput.trim());
      setIssuesPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [issueSearchInput]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setProviderDebouncedSearch(providerSearchInput.trim());
      setProvidersPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [providerSearchInput]);

  const effectiveCustomRangeValid =
    rangePreset !== "CUSTOM" || Boolean(customStartDate || customEndDate);

  const fetchOverview = useCallback(async () => {
    if (!effectiveCustomRangeValid) return;

    overviewAbortRef.current?.abort();
    const controller = new AbortController();
    overviewAbortRef.current = controller;
    const seq = ++overviewSeqRef.current;

    try {
      setOverviewLoading(true);
      setOverviewError(null);
      const data = await adminRevenueService.getOverview(
        {
          rangePreset,
          startDate: rangePreset === "CUSTOM" ? customStartDate || undefined : undefined,
          endDate: rangePreset === "CUSTOM" ? customEndDate || undefined : undefined,
          fundingType: fundingType === "ALL" ? undefined : fundingType,
        },
        controller.signal
      );
      if (overviewSeqRef.current === seq) {
        setOverview(data);
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError") return;
      if (overviewSeqRef.current !== seq) return;
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to load platform revenue overview.";
      setOverviewError(msg);
      toast.error(msg);
    } finally {
      if (overviewSeqRef.current === seq) {
        setOverviewLoading(false);
      }
    }
  }, [rangePreset, customStartDate, customEndDate, fundingType, effectiveCustomRangeValid]);

  const fetchIssues = useCallback(async () => {
    if (!effectiveCustomRangeValid) return;

    issuesAbortRef.current?.abort();
    const controller = new AbortController();
    issuesAbortRef.current = controller;
    const seq = ++issuesSeqRef.current;

    try {
      setIssuesLoading(true);
      setIssuesError(null);
      const data = await adminRevenueService.getIssues(
        {
          page: issuesPage,
          pageSize: PAGE_SIZE,
          search: issueDebouncedSearch || undefined,
          rangePreset,
          startDate: rangePreset === "CUSTOM" ? customStartDate || undefined : undefined,
          endDate: rangePreset === "CUSTOM" ? customEndDate || undefined : undefined,
          fundingType: fundingType === "ALL" ? undefined : fundingType,
          issueStatus: issueStatusFilter === "ALL" ? undefined : issueStatusFilter,
          recognitionStatus: recognitionFilter === "ALL" ? undefined : recognitionFilter,
          reversalStatus: reversalFilter === "ALL" ? undefined : reversalFilter,
        },
        controller.signal
      );
      if (issuesSeqRef.current === seq) {
        setIssues(data.items);
        setIssuesTotalItems(data.pagination.totalItems);
        setIssuesTotalPages(Math.max(1, data.pagination.totalPages));
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError") return;
      if (issuesSeqRef.current !== seq) return;
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to load issue-wise platform revenue.";
      setIssuesError(msg);
    } finally {
      if (issuesSeqRef.current === seq) {
        setIssuesLoading(false);
      }
    }
  }, [
    issuesPage,
    issueDebouncedSearch,
    rangePreset,
    customStartDate,
    customEndDate,
    fundingType,
    issueStatusFilter,
    recognitionFilter,
    reversalFilter,
    effectiveCustomRangeValid,
  ]);

  const fetchProviders = useCallback(async () => {
    providersAbortRef.current?.abort();
    const controller = new AbortController();
    providersAbortRef.current = controller;
    const seq = ++providersSeqRef.current;

    try {
      setProvidersLoading(true);
      setProvidersError(null);
      const data = await adminRevenueService.getProviders(
        {
          page: providersPage,
          pageSize: PAGE_SIZE,
          search: providerDebouncedSearch || undefined,
        },
        controller.signal
      );
      if (providersSeqRef.current === seq) {
        setProviders(data.items);
        setProvidersTotalItems(data.pagination.totalItems);
        setProvidersTotalPages(Math.max(1, data.pagination.totalPages));
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError") return;
      if (providersSeqRef.current !== seq) return;
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to load provider financial overview.";
      setProvidersError(msg);
    } finally {
      if (providersSeqRef.current === seq) {
        setProvidersLoading(false);
      }
    }
  }, [providersPage, providerDebouncedSearch]);

  useEffect(() => {
    fetchOverview();
    return () => overviewAbortRef.current?.abort();
  }, [fetchOverview]);

  useEffect(() => {
    if (activeTab === "ISSUES") {
      fetchIssues();
    }
    return () => issuesAbortRef.current?.abort();
  }, [activeTab, fetchIssues]);

  useEffect(() => {
    if (activeTab === "PROVIDERS") {
      fetchProviders();
    }
    return () => providersAbortRef.current?.abort();
  }, [activeTab, fetchProviders]);

  const handleRefresh = () => {
    fetchOverview();
    if (activeTab === "ISSUES") {
      fetchIssues();
    } else {
      fetchProviders();
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <AdminPageHeader
          title="Platform Revenue"
          description="Read-only reporting of JanFix 5% platform fee allocations, monthly recognition trends, and separate provider wallet allocations."
          className="mb-0"
        />
        <button
          type="button"
          onClick={handleRefresh}
          disabled={overviewLoading || issuesLoading || providersLoading}
          className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw
            className={`h-4 w-4 ${overviewLoading || issuesLoading || providersLoading ? "animate-spin" : ""}`}
          />
          Refresh
        </button>
      </div>

      {/* Accounting Clarification Banner (Part 2.2) */}
      <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
          <div className="space-y-1">
            <p className="font-medium">Accounting Basis & Terminology</p>
            <p className="text-xs leading-relaxed text-blue-800">
              Platform fee figures represent JanFix&apos;s 5% allocation on eligible community-funded projects.
              They are shown before Stripe processing fees and operating costs. Stripe refund events are not
              automatically reflected in this report yet.
            </p>
          </div>
        </div>
      </div>

      {/* Synchronized Date & Funding Scope Filter */}
      <AdminCard className="p-4">
        <AdminFilterBar>
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label htmlFor="rev-range-preset" className="mb-1 block text-xs font-medium text-slate-600">
                Date Window (Asia/Kolkata)
              </label>
              <AdminFilterSelect
                value={rangePreset}
                onChange={(val) => {
                  setRangePreset(val as RevenueRangePreset);
                  setIssuesPage(1);
                }}
                options={RANGE_OPTIONS}
              />
            </div>

            {rangePreset === "CUSTOM" && (
              <>
                <div>
                  <label htmlFor="rev-start-date" className="mb-1 block text-xs font-medium text-slate-600">
                    Start Date
                  </label>
                  <input
                    id="rev-start-date"
                    type="date"
                    value={customStartDate}
                    onChange={(e) => {
                      setCustomStartDate(e.target.value);
                      setIssuesPage(1);
                    }}
                    className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label htmlFor="rev-end-date" className="mb-1 block text-xs font-medium text-slate-600">
                    End Date
                  </label>
                  <input
                    id="rev-end-date"
                    type="date"
                    value={customEndDate}
                    onChange={(e) => {
                      setCustomEndDate(e.target.value);
                      setIssuesPage(1);
                    }}
                    className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="rev-funding-type" className="mb-1 block text-xs font-medium text-slate-600">
                Funding Scope
              </label>
              <AdminFilterSelect
                value={fundingType}
                onChange={(val) => {
                  setFundingType(val as "ALL" | "COMMUNITY_FUNDING" | "NGO_OWN_FUNDING");
                  setIssuesPage(1);
                }}
                options={FUNDING_TYPE_OPTIONS}
              />
            </div>
          </div>
        </AdminFilterBar>
      </AdminCard>

      {/* Historical Fallback Date Notice (Part 2.5) */}
      {overview && overview.platformFees.fallbackRecognitionDateCount > 0 && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p>
            <span className="font-semibold">
              {overview.platformFees.fallbackRecognitionDateCount} historical{" "}
              {overview.platformFees.fallbackRecognitionDateCount === 1 ? "project uses" : "projects use"} fallback recognition dates
            </span>{" "}
            (using <code className="rounded bg-amber-100 px-1 py-0.5">selectedAt</code> or{" "}
            <code className="rounded bg-amber-100 px-1 py-0.5">createdAt</code> where{" "}
            <code className="rounded bg-amber-100 px-1 py-0.5">goalReachedAt</code> was absent). Source records remain untouched.
          </p>
        </div>
      )}

      {/* Overview KPIs + Separate Provider Allocation Strip */}
      {overviewLoading && !overview ? (
        <AdminLoadingState message="Loading platform revenue overview..." />
      ) : overviewError && !overview ? (
        <AdminErrorState message={overviewError} />
      ) : overview ? (
        <div className="space-y-6">
          {/* Section 1: Platform Fee Revenue (5% Allocation) */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">
                Platform Fee Allocation (5% on Community-Funded Projects)
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <AdminCard className="p-4">
                <p className="text-xs font-medium text-slate-500">Platform Fees Earned</p>
                <p className="mt-1.5 text-2xl font-bold text-emerald-700">
                  {formatPaiseToINR(overview.platformFees.earnedPlatformFeesPaise)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  From {overview.platformFees.fundedCommunityProjectsCount} goal-reached+ project(s)
                </p>
              </AdminCard>

              <AdminCard className="p-4">
                <p className="text-xs font-medium text-slate-500">Potential Platform Fees</p>
                <p className="mt-1.5 text-2xl font-bold text-amber-600">
                  {formatPaiseToINR(overview.platformFees.potentialPlatformFeesPaise)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {overview.platformFees.fundraisingCommunityProjectsCount} project(s) fundraising (not earned yet)
                </p>
              </AdminCard>

              <AdminCard className="p-4">
                <p className="text-xs font-medium text-slate-500">Recorded Platform Fee Reversals</p>
                <p className="mt-1.5 text-2xl font-bold text-slate-800">
                  {formatPaiseToINR(overview.platformFees.recordedPlatformFeeReversalsPaise)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {overview.platformFees.automaticStripeRefundWebhookSupported
                    ? "Explicit fee reversal records"
                    : "Stripe refund recognition not enabled"}
                </p>
              </AdminCard>

              <AdminCard className="p-4">
                <p className="text-xs font-medium text-slate-500">Net Recognized Platform Fees</p>
                <p className="mt-1.5 text-2xl font-bold text-slate-900">
                  {formatPaiseToINR(overview.platformFees.netRecognizedPlatformFeesPaise)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Earned fees minus recorded fee reversals
                </p>
              </AdminCard>

              <AdminCard className="p-4">
                <p className="text-xs font-medium text-slate-500">Funded Community Projects</p>
                <p className="mt-1.5 text-2xl font-bold text-blue-700">
                  {overview.platformFees.fundedCommunityProjectsCount}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {overview.platformFees.ngoOwnFundedProjectsCount > 0
                    ? `${overview.platformFees.ngoOwnFundedProjectsCount} NGO own-funded excluded from fees`
                    : "Goal-reached, planned & resolved"}
                </p>
              </AdminCard>
            </div>
          </div>

          {/* Section 2: Separate Operational Strip — Provider Wallet Allocations */}
          <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Provider Wallet Allocations (Not Platform Revenue)
                </h2>
              </div>
              <span className="text-xs text-slate-600">
                Internal wallet allocations from community project budgets ({overview.providerAllocations.completedWalletTransactionsCount} completed tx)
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-md border border-indigo-100 bg-white p-3.5">
                <p className="text-xs font-medium text-slate-500">Total Provider Budget Allocated</p>
                <p className="mt-1 text-lg font-bold text-slate-900">
                  {formatPaiseToINR(overview.providerAllocations.totalProviderBudgetAllocatedPaise)}
                </p>
              </div>
              <div className="rounded-md border border-indigo-100 bg-white p-3.5">
                <p className="text-xs font-medium text-slate-500">Operational Support Credited</p>
                <p className="mt-1 text-lg font-bold text-indigo-700">
                  {formatPaiseToINR(overview.providerAllocations.operationalSupportCreditedPaise)}
                </p>
              </div>
              <div className="rounded-md border border-indigo-100 bg-white p-3.5">
                <p className="text-xs font-medium text-slate-500">Completion Releases Credited</p>
                <p className="mt-1 text-lg font-bold text-emerald-700">
                  {formatPaiseToINR(overview.providerAllocations.completionReleasesCreditedPaise)}
                </p>
              </div>
              <div className="rounded-md border border-indigo-100 bg-white p-3.5">
                <p className="text-xs font-medium text-slate-500">Outstanding Provider Allocations</p>
                <p className="mt-1 text-lg font-bold text-amber-700">
                  {formatPaiseToINR(overview.providerAllocations.outstandingProviderAllocationsPaise)}
                </p>
              </div>
            </div>
          </div>

          {/* Section 3: Monthly Trends */}
          <RevenueTrendChart trends={overview.trends} />
        </div>
      ) : null}

      {/* Section 4: Issue-Wise Revenue & Provider Financial Overview Tabs */}
      <AdminCard>
        <div className="flex border-b border-slate-200 px-6 pt-3">
          <button
            type="button"
            onClick={() => setActiveTab("ISSUES")}
            className={`mr-6 border-b-2 pb-3 text-sm font-semibold transition-colors ${
              activeTab === "ISSUES"
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Issue-Wise Revenue
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("PROVIDERS")}
            className={`border-b-2 pb-3 text-sm font-semibold transition-colors ${
              activeTab === "PROVIDERS"
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Provider Financial Overview
          </button>
        </div>

        {activeTab === "ISSUES" ? (
          <div>
            <div className="border-b border-slate-200 p-4">
              <AdminFilterBar>
                <AdminSearchBar
                  value={issueSearchInput}
                  onChange={setIssueSearchInput}
                  placeholder="Search by issue title or provider name..."
                  className="lg:max-w-xs"
                />
                <AdminFilterSelect
                  value={issueStatusFilter}
                  onChange={(val) => {
                    setIssueStatusFilter(val as IssueStatus | "ALL");
                    setIssuesPage(1);
                  }}
                  options={ISSUE_STATUS_OPTIONS}
                />
                <AdminFilterSelect
                  value={recognitionFilter}
                  onChange={(val) => {
                    setRecognitionFilter(val as FeeRecognitionStatus | "ALL");
                    setIssuesPage(1);
                  }}
                  options={RECOGNITION_OPTIONS}
                />
                <AdminFilterSelect
                  value={reversalFilter}
                  onChange={(val) => {
                    setReversalFilter(val as ReversalStatus | "ALL");
                    setIssuesPage(1);
                  }}
                  options={REVERSAL_OPTIONS}
                />
              </AdminFilterBar>
            </div>

            {issuesLoading ? (
              <AdminLoadingState message="Loading issue revenue breakdown..." />
            ) : issuesError ? (
              <AdminErrorState message={issuesError} />
            ) : issues.length === 0 ? (
              <AdminEmptyState message="No issues match the selected revenue filters." />
            ) : (
              <>
                <AdminTable
                  minWidth="min-w-[1100px]"
                  columns={[
                    "Issue",
                    "Funding Type",
                    "Selected Provider",
                    { header: "Provider Budget", align: "right" },
                    { header: "Fee Rate", align: "right" },
                    { header: "Platform Fee", align: "right" },
                    { header: "Raised / Target", align: "right" },
                    "Recognition",
                    "Recognition Date",
                    "Reversal",
                    "Issue Status",
                  ]}
                >
                  {issues.map((item) => {
                    const badge = getRecognitionBadge(item.feeRecognitionStatus);
                    return (
                      <tr
                        key={item.issueId}
                        onClick={() => setSelectedIssueId(item.issueId)}
                        className="cursor-pointer hover:bg-slate-50"
                      >
                        <td className="px-6 py-3.5 text-sm">
                          <div className="font-medium text-slate-900">{item.title}</div>
                          <div className="font-mono text-[11px] text-slate-400">#{item.issueId.slice(-8)}</div>
                        </td>
                        <td className="px-6 py-3.5 text-xs font-medium text-slate-700">
                          {item.fundingType === "COMMUNITY_FUNDING" ? "Community Funded" : "NGO Own Funded"}
                        </td>
                        <td className="px-6 py-3.5 text-sm text-slate-700">
                          {item.selectedProvider ? item.selectedProvider.displayName : "—"}
                        </td>
                        <td className="px-6 py-3.5 text-right text-sm font-medium text-slate-900">
                          {item.fundingType === "NGO_OWN_FUNDING" ? "N/A" : formatPaiseToINR(item.providerBudgetPaise)}
                        </td>
                        <td className="px-6 py-3.5 text-right text-sm text-slate-600">
                          {item.fundingType === "NGO_OWN_FUNDING" ? "0%" : `${item.platformFeeRatePercent}%`}
                        </td>
                        <td className="px-6 py-3.5 text-right text-sm font-semibold text-slate-900">
                          {formatPaiseToINR(item.platformFeePaise)}
                        </td>
                        <td className="px-6 py-3.5 text-right text-xs text-slate-600">
                          {item.fundingType === "NGO_OWN_FUNDING" ? (
                            "—"
                          ) : (
                            <span>
                              {formatPaiseToINR(item.amountRaisedPaise)} / {formatPaiseToINR(item.fundingTargetPaise)}
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-3.5 text-sm">
                          <StatusBadge label={badge.label} variant={badge.variant} />
                        </td>
                        <td className="px-6 py-3.5 text-xs text-slate-600">
                          {item.recognitionDate ? (
                            <div>
                              <span>{formatScheduledDateTime(item.recognitionDate)}</span>
                              {item.usedFallbackDate && (
                                <span className="mt-0.5 block text-[11px] text-amber-700">
                                  Fallback date
                                </span>
                              )}
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-6 py-3.5 text-xs text-slate-600">
                          {item.reversalStatus === "REVERSED"
                            ? formatPaiseToINR(item.recordedFeeReversalPaise)
                            : "None"}
                        </td>
                        <td className="px-6 py-3.5 text-sm">
                          <StatusBadge status={item.status} />
                        </td>
                      </tr>
                    );
                  })}
                </AdminTable>

                <AdminPagination
                  currentPage={issuesPage}
                  totalPages={issuesTotalPages}
                  onPageChange={setIssuesPage}
                  startIndex={(issuesPage - 1) * PAGE_SIZE}
                  endIndex={issuesPage * PAGE_SIZE}
                  totalItems={issuesTotalItems}
                />
              </>
            )}
          </div>
        ) : (
          <div>
            <div className="border-b border-slate-200 p-4">
              <AdminFilterBar>
                <AdminSearchBar
                  value={providerSearchInput}
                  onChange={setProviderSearchInput}
                  placeholder="Search by service provider name or organization..."
                  className="lg:max-w-sm"
                />
              </AdminFilterBar>
            </div>

            {providersLoading ? (
              <AdminLoadingState message="Loading provider financial overview..." />
            ) : providersError ? (
              <AdminErrorState message={providersError} />
            ) : providers.length === 0 ? (
              <AdminEmptyState message="No providers found with selected projects or wallet activity." />
            ) : (
              <>
                <AdminTable
                  minWidth="min-w-[1100px]"
                  columns={[
                    "Service Provider",
                    { header: "Selected Projects", align: "right" },
                    { header: "Community Budgets", align: "right" },
                    { header: "Op. Support Credited", align: "right" },
                    { header: "Completion Credited", align: "right" },
                    { header: "Total Credits", align: "right" },
                    { header: "Expected Outstanding", align: "right" },
                    { header: "Wallet Balance", align: "right" },
                    "Reconciliation",
                  ]}
                >
                  {providers.map((provider) => {
                    const hasIssue = !provider.isWalletReconciled || provider.hasMissingCreditAnomaly;
                    return (
                      <tr
                        key={provider.providerUserId}
                        onClick={() => setSelectedProviderUserId(provider.providerUserId)}
                        className="cursor-pointer hover:bg-slate-50"
                      >
                        <td className="px-6 py-3.5 text-sm">
                          <div className="font-medium text-slate-900">{provider.providerName}</div>
                          <div className="text-xs text-slate-500">
                            {provider.fullName} {provider.providerType ? `• ${provider.providerType}` : ""}
                          </div>
                        </td>
                        <td className="px-6 py-3.5 text-right text-sm text-slate-700">
                          <div>{provider.selectedProjectCount}</div>
                          {provider.ngoOwnFundedProjectCount > 0 && (
                            <div className="text-[11px] text-slate-400">
                              ({provider.ngoOwnFundedProjectCount} NGO)
                            </div>
                          )}
                        </td>
                        <td className="px-6 py-3.5 text-right text-sm font-medium text-slate-900">
                          {formatPaiseToINR(provider.totalSelectedCommunityBudgetPaise)}
                        </td>
                        <td className="px-6 py-3.5 text-right text-sm text-indigo-700">
                          {formatPaiseToINR(provider.operationalSupportCreditedPaise)}
                        </td>
                        <td className="px-6 py-3.5 text-right text-sm text-emerald-700">
                          {formatPaiseToINR(provider.completionReleasesCreditedPaise)}
                        </td>
                        <td className="px-6 py-3.5 text-right text-sm font-semibold text-slate-900">
                          {formatPaiseToINR(provider.totalWalletCreditsPaise)}
                        </td>
                        <td className="px-6 py-3.5 text-right text-sm font-medium text-amber-700">
                          {formatPaiseToINR(provider.expectedRemainingReleasesPaise)}
                        </td>
                        <td className="px-6 py-3.5 text-right text-sm font-semibold text-slate-900">
                          {formatPaiseToINR(provider.currentWalletBalancePaise)}
                        </td>
                        <td className="px-6 py-3.5 text-sm">
                          {hasIssue ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
                              <ShieldAlert className="h-3.5 w-3.5" />
                              Review Needed
                            </span>
                          ) : (
                            <StatusBadge label="RECONCILED" variant="emerald" />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </AdminTable>

                <AdminPagination
                  currentPage={providersPage}
                  totalPages={providersTotalPages}
                  onPageChange={setProvidersPage}
                  startIndex={(providersPage - 1) * PAGE_SIZE}
                  endIndex={providersPage * PAGE_SIZE}
                  totalItems={providersTotalItems}
                />
              </>
            )}
          </div>
        )}
      </AdminCard>

      <IssueRevenueDrawer
        issueId={selectedIssueId}
        onClose={() => setSelectedIssueId(null)}
      />

      <AdminProviderFinanceDrawer
        providerUserId={selectedProviderUserId}
        onClose={() => setSelectedProviderUserId(null)}
      />
    </div>
  );
};

export default AdminPlatformRevenuePage;
