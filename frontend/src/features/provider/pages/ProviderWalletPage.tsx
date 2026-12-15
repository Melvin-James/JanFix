import React, { useEffect, useState, useCallback, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Wallet,
  ArrowDownLeft,
  Info,
  AlertTriangle,
  RefreshCw,
  Briefcase,
  Clock,
  CheckCircle2,
  Eye,
} from "lucide-react";
import toast from "react-hot-toast";
import ProviderLayout from "../components/workspace/ProviderLayout";
import { SearchBar } from "../../../components/UI/SearchBar";
import { FilterSelect } from "../../../components/UI/FilterSelect";
import { Pagination } from "../../../components/UI/Pagination";
import { StatusBadge } from "../../../components/UI/StatusBadge";
import { Table } from "../../../components/UI/Table";
import { LoadingState } from "../../../components/UI/LoadingState";
import { ErrorState } from "../../../components/UI/ErrorState";
import { EmptyState } from "../../../components/UI/EmptyState";
import { ProjectFinancialDetailModal } from "../components/workspace/ProjectFinancialDetailModal";
import {
  providerExecutionService,
  type ProviderWalletTransactionItem,
} from "../services/providerExecutionService";
import type {
  ProviderProjectFinancialItem,
  ProviderRevenueOverview,
} from "../types/providerRevenueTypes";
import { formatPaiseToINR } from "../../../utils/currency";
import { formatDate, formatScheduledDateTime } from "../../../utils/date";

type ActiveTab = "projects" | "transactions";

const PAGE_SIZE = 10;

function parseWalletTabParam(raw: string | null): ActiveTab {
  return raw?.trim().toLowerCase() === "transactions" ? "transactions" : "projects";
}

export const ProviderWalletPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    parseWalletTabParam(searchParams.get("tab"))
  );

  useEffect(() => {
    const parsed = parseWalletTabParam(searchParams.get("tab"));
    setActiveTab((prev) => (prev === parsed ? prev : parsed));
  }, [searchParams]);

  const handleTabChange = (tab: ActiveTab) => {
    setActiveTab(tab);
    const nextParams = new URLSearchParams(searchParams);
    if (tab === "projects") {
      nextParams.delete("tab");
    } else {
      nextParams.set("tab", tab);
    }
    setSearchParams(nextParams);
  };

  const [overview, setOverview] = useState<ProviderRevenueOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  // Project Breakdown state
  const [projects, setProjects] = useState<ProviderProjectFinancialItem[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [projectSearchInput, setProjectSearchInput] = useState("");
  const [projectSearch, setProjectSearch] = useState("");
  const [projectStatusFilter, setProjectStatusFilter] = useState("ALL");
  const [projectFundingFilter, setProjectFundingFilter] = useState("ALL");
  const [projectPage, setProjectPage] = useState(1);
  const [projectTotalItems, setProjectTotalItems] = useState(0);
  const [projectTotalPages, setProjectTotalPages] = useState(1);

  // Wallet Transactions state
  const [transactions, setTransactions] = useState<ProviderWalletTransactionItem[]>([]);
  const [txLoading, setTxLoading] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);
  const [txSearchInput, setTxSearchInput] = useState("");
  const [txSearch, setTxSearch] = useState("");
  const [txTypeFilter, setTxTypeFilter] = useState<
    "ALL" | "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE"
  >("ALL");
  const [txStatusFilter, setTxStatusFilter] = useState<"ALL" | "COMPLETED">("ALL");
  const [txStartDate, setTxStartDate] = useState("");
  const [txEndDate, setTxEndDate] = useState("");
  const [txPage, setTxPage] = useState(1);
  const [txTotalItems, setTxTotalItems] = useState(0);
  const [txTotalPages, setTxTotalPages] = useState(1);

  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);

  const overviewAbortRef = useRef<AbortController | null>(null);
  const projectsAbortRef = useRef<AbortController | null>(null);
  const projectsSeqRef = useRef(0);
  const txAbortRef = useRef<AbortController | null>(null);
  const txSeqRef = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setProjectSearch(projectSearchInput.trim());
      setProjectPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [projectSearchInput]);

  useEffect(() => {
    const t = setTimeout(() => {
      setTxSearch(txSearchInput.trim());
      setTxPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [txSearchInput]);

  const fetchOverview = useCallback(async () => {
    overviewAbortRef.current?.abort();
    const controller = new AbortController();
    overviewAbortRef.current = controller;

    try {
      setOverviewLoading(true);
      setOverviewError(null);
      const data = await providerExecutionService.getRevenueOverview(controller.signal);
      setOverview(data);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError") return;
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to load provider revenue & wallet overview.";
      setOverviewError(msg);
      toast.error(msg);
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  const fetchProjects = useCallback(async () => {
    projectsAbortRef.current?.abort();
    const controller = new AbortController();
    projectsAbortRef.current = controller;
    const seq = ++projectsSeqRef.current;

    try {
      setProjectsLoading(true);
      setProjectsError(null);
      const res = await providerExecutionService.getRevenueProjects(
        {
          page: projectPage,
          pageSize: PAGE_SIZE,
          search: projectSearch || undefined,
          status: projectStatusFilter,
          fundingType: projectFundingFilter,
        },
        controller.signal
      );
      if (projectsSeqRef.current === seq) {
        setProjects(res.items);
        setProjectTotalItems(res.pagination.totalItems);
        setProjectTotalPages(Math.max(1, res.pagination.totalPages));
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError") return;
      if (projectsSeqRef.current !== seq) return;
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to load project financial breakdown.";
      setProjectsError(msg);
    } finally {
      if (projectsSeqRef.current === seq) {
        setProjectsLoading(false);
      }
    }
  }, [projectPage, projectSearch, projectStatusFilter, projectFundingFilter]);

  const fetchTransactions = useCallback(async () => {
    txAbortRef.current?.abort();
    const controller = new AbortController();
    txAbortRef.current = controller;
    const seq = ++txSeqRef.current;

    try {
      setTxLoading(true);
      setTxError(null);
      const res = await providerExecutionService.getWallet(
        txPage,
        PAGE_SIZE,
        {
          type: txTypeFilter,
          status: txStatusFilter,
          startDate: txStartDate || undefined,
          endDate: txEndDate || undefined,
          search: txSearch || undefined,
        },
        controller.signal
      );
      if (txSeqRef.current === seq) {
        setTransactions(res.transactions);
        setTxTotalItems(res.total);
        setTxTotalPages(Math.max(1, res.totalPages));
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError") return;
      if (txSeqRef.current !== seq) return;
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to load wallet transaction history.";
      setTxError(msg);
    } finally {
      if (txSeqRef.current === seq) {
        setTxLoading(false);
      }
    }
  }, [txPage, txTypeFilter, txStatusFilter, txStartDate, txEndDate, txSearch]);

  useEffect(() => {
    void fetchOverview();
    return () => overviewAbortRef.current?.abort();
  }, [fetchOverview]);

  useEffect(() => {
    if (activeTab === "projects") {
      void fetchProjects();
    }
    return () => projectsAbortRef.current?.abort();
  }, [activeTab, fetchProjects]);

  useEffect(() => {
    if (activeTab === "transactions") {
      void fetchTransactions();
    }
    return () => txAbortRef.current?.abort();
  }, [activeTab, fetchTransactions]);

  const handleRefresh = () => {
    void fetchOverview();
    if (activeTab === "projects") void fetchProjects();
    else void fetchTransactions();
  };

  return (
    <ProviderLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Wallet className="h-5 w-5 text-emerald-600" />
              <span>Revenue &amp; Wallet</span>
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Track selected project budgets, credited internal wallet allocations, expected releases, and immutable ledger history.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
        </div>

        {/* Internal Wallet Restriction Notice */}
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
          <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            These amounts represent allocations credited to your internal JanFix wallet. Bank or UPI withdrawals are not currently available.
          </span>
        </div>

        {/* Reconciliation Warnings */}
        {overview &&
          (!overview.reconciliation.isReconciled ||
            overview.expectedReleases.anomalyCount > 0 ||
            overview.anomalyWarnings.length > 0) && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50/80 p-4 space-y-2 text-xs text-red-900"
            >
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
                <span>Wallet Reconciliation Warning</span>
              </div>
              {!overview.reconciliation.isReconciled && (
                <p>
                  Stored wallet balance (
                  <strong className="font-mono">
                    {formatPaiseToINR(overview.reconciliation.storedBalancePaise, {
                      alwaysShowDecimals: true,
                    })}
                  </strong>
                  ) disagrees with calculated transaction total (
                  <strong className="font-mono">
                    {formatPaiseToINR(overview.reconciliation.expectedBalancePaise, {
                      alwaysShowDecimals: true,
                    })}
                  </strong>
                  ). Please contact a JanFix administrator for ledger review.
                </p>
              )}
              {overview.anomalyWarnings.length > 0 && (
                <ul className="list-disc pl-4 space-y-0.5">
                  {overview.anomalyWarnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

        {/* Section A: Overview KPIs */}
        {overviewLoading && !overview ? (
          <LoadingState message="Loading revenue & wallet summary..." />
        ) : overviewError ? (
          <div className="rounded-xl border border-red-200 bg-red-50/40 p-4 space-y-2">
            <ErrorState message={overviewError} />
            <button
              type="button"
              onClick={fetchOverview}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : overview ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-2xs">
                <p className="text-[11px] font-medium text-emerald-800 uppercase tracking-wider">
                  Internal Wallet Balance
                </p>
                <p className="text-xl font-bold text-emerald-800 mt-1 font-mono">
                  {formatPaiseToINR(overview.wallet.balancePaise, {
                    alwaysShowDecimals: true,
                  })}
                </p>
                <p className="text-[11px] text-emerald-700 mt-1">
                  {overview.reconciliation.isReconciled
                    ? `Reconciled across ${overview.credited.completedTransactionsCount} completed credit${
                        overview.credited.completedTransactionsCount === 1 ? "" : "s"
                      }`
                    : `Calculated tx net: ${formatPaiseToINR(
                        overview.reconciliation.expectedBalancePaise,
                        { alwaysShowDecimals: true }
                      )}`}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                  Total Credited
                </p>
                <p className="text-xl font-bold text-slate-900 mt-1 font-mono">
                  {formatPaiseToINR(overview.credited.totalCreditedPaise, {
                    alwaysShowDecimals: true,
                  })}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Op: {formatPaiseToINR(overview.credited.operationalSupportPaise)} • Comp:{" "}
                  {formatPaiseToINR(overview.credited.completionReleasePaise)}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                  Selected Community Budgets
                </p>
                <p className="text-xl font-bold text-slate-900 mt-1 font-mono">
                  {formatPaiseToINR(overview.projects.totalSelectedCommunityBudgetPaise, {
                    alwaysShowDecimals: true,
                  })}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Contracted across {overview.projects.communitySelectedCount} community project
                  {overview.projects.communitySelectedCount === 1 ? "" : "s"}
                  {overview.projects.ngoOwnFundedCount > 0
                    ? ` (+${overview.projects.ngoOwnFundedCount} NGO self-funded)`
                    : ""}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                  Expected Remaining Releases
                </p>
                <p className="text-xl font-bold text-indigo-700 mt-1 font-mono">
                  {formatPaiseToINR(
                    overview.expectedReleases.totalRemainingCommunityAllocationPaise,
                    { alwaysShowDecimals: true }
                  )}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Eligible now: {formatPaiseToINR(overview.expectedReleases.remainingEligiblePaise)}{" "}
                  • In review: {formatPaiseToINR(overview.expectedReleases.awaitingCompletionApprovalPaise)}
                </p>
              </div>
            </div>

            {/* Section B: Earnings & Release Pipeline */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Briefcase className="h-4 w-4 text-emerald-600" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Earnings &amp; Release Pipeline Breakdown
                  </h2>
                </div>
                <span className="text-[11px] text-slate-500">
                  Active budgets:{" "}
                  <strong className="text-slate-800">
                    {formatPaiseToINR(overview.projects.activeCommunityBudgetPaise)}
                  </strong>{" "}
                  • Completed earnings:{" "}
                  <strong className="text-emerald-700">
                    {formatPaiseToINR(overview.projects.completedCommunityEarningsPaise)}
                  </strong>
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 space-y-2.5">
                  <div className="flex items-center justify-between font-semibold text-slate-900">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      <span>Operational Support Stage</span>
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Released upon GOAL_REACHED
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <p className="text-slate-500">Already Credited</p>
                      <p className="text-sm font-bold font-mono text-emerald-700 mt-0.5">
                        {formatPaiseToINR(overview.credited.operationalSupportPaise, {
                          alwaysShowDecimals: true,
                        })}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Expected / Remaining</p>
                      <p className="text-sm font-bold font-mono text-slate-900 mt-0.5">
                        {formatPaiseToINR(
                          overview.expectedReleases.expectedOperationalSupportPaise,
                          { alwaysShowDecimals: true }
                        )}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 space-y-2.5">
                  <div className="flex items-center justify-between font-semibold text-slate-900">
                    <span className="flex items-center gap-1.5">
                      <Clock className="h-4 w-4 text-indigo-600" />
                      <span>Completion Release Stage</span>
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Released after admin approval
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div>
                      <p className="text-slate-500">Credited</p>
                      <p className="text-sm font-bold font-mono text-emerald-700 mt-0.5">
                        {formatPaiseToINR(overview.credited.completionReleasePaise, {
                          alwaysShowDecimals: true,
                        })}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Awaiting Approval</p>
                      <p className="text-sm font-bold font-mono text-amber-700 mt-0.5">
                        {formatPaiseToINR(
                          overview.expectedReleases.awaitingCompletionApprovalPaise,
                          { alwaysShowDecimals: true }
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">In Progress / Locked</p>
                      <p className="text-sm font-bold font-mono text-slate-800 mt-0.5">
                        {formatPaiseToINR(
                          overview.expectedReleases.pendingExecutionCompletionPaise,
                          { alwaysShowDecimals: true }
                        )}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : null}

        {/* Section Tabs */}
        <div className="border-b border-slate-200">
          <div role="tablist" aria-label="Revenue & Wallet Sections" className="flex gap-2 -mb-px">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "projects"}
              onClick={() => handleTabChange("projects")}
              className={`border-b-2 px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                activeTab === "projects"
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              Project Financial Breakdown
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "transactions"}
              onClick={() => handleTabChange("transactions")}
              className={`border-b-2 px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                activeTab === "transactions"
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              Wallet Transaction History
            </button>
          </div>
        </div>

        {/* Section C: Project Financial Breakdown */}
        {activeTab === "projects" && (
          <div className="space-y-4">
            <div className="flex flex-col lg:flex-row gap-3">
              <div className="flex-1">
                <SearchBar
                  value={projectSearchInput}
                  onChange={setProjectSearchInput}
                  placeholder="Search selected projects by title or location..."
                />
              </div>
              <FilterSelect
                value={projectFundingFilter}
                onChange={(v) => {
                  setProjectFundingFilter(v);
                  setProjectPage(1);
                }}
                options={[
                  { value: "ALL", label: "All Funding Types" },
                  { value: "COMMUNITY_FUNDING", label: "Community Funded" },
                  { value: "NGO_OWN_FUNDING", label: "NGO Own-Funded" },
                ]}
              />
              <FilterSelect
                value={projectStatusFilter}
                onChange={(v) => {
                  setProjectStatusFilter(v);
                  setProjectPage(1);
                }}
                options={[
                  { value: "ALL", label: "All Lifecycles" },
                  { value: "ACTIVE", label: "Active Projects" },
                  { value: "COMPLETED", label: "Completed / Resolved" },
                  { value: "GOAL_REACHED", label: "Goal Reached" },
                  { value: "PLANNED", label: "Planned / Execution" },
                ]}
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
              {projectsLoading ? (
                <div className="py-12">
                  <LoadingState message="Loading project financials..." />
                </div>
              ) : projectsError ? (
                <div className="p-6 space-y-2">
                  <ErrorState message={projectsError} />
                  <button
                    type="button"
                    onClick={fetchProjects}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : projects.length === 0 ? (
                <div className="py-10">
                  <EmptyState message="No selected project financials match your filters." />
                </div>
              ) : (
                <>
                  <Table
                    columns={[
                      { header: "Project" },
                      { header: "Funding" },
                      { header: "Status" },
                      { header: "Budget", align: "right" },
                      { header: "Op Support (Credited)", align: "right" },
                      { header: "Completion (Credited)", align: "right" },
                      { header: "Remaining Expected", align: "right" },
                      { header: "Details", align: "right" },
                    ]}
                  >
                    {projects.map((p) => {
                      const isCommunity = p.fundingType === "COMMUNITY_FUNDING";
                      return (
                        <tr
                          key={p.issueId}
                          onClick={() => setSelectedIssueId(p.issueId)}
                          className="hover:bg-slate-50/80 transition-colors text-xs cursor-pointer"
                        >
                          <td className="px-6 py-3.5">
                            <p className="font-semibold text-slate-900">{p.title}</p>
                            <p className="text-[11px] text-slate-500">
                              {p.locationSummary || "Civic Project"} • Selected{" "}
                              {formatDate(p.selectedAt)}
                            </p>
                          </td>
                          <td className="px-6 py-3.5">
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                              {isCommunity ? "Community" : "NGO Own"}
                            </span>
                          </td>
                          <td className="px-6 py-3.5 space-y-1">
                            <StatusBadge status={p.status} className="text-[11px] py-0.5" />
                            {p.hasReconciliationAnomaly && (
                              <span className="block text-[10px] font-semibold text-red-700">
                                Missing Credit Anomaly
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-3.5 text-right font-mono font-semibold text-slate-900">
                            {isCommunity
                              ? formatPaiseToINR(p.selectedBudgetPaise, {
                                  alwaysShowDecimals: true,
                                })
                              : "Self-Funded"}
                          </td>
                          <td className="px-6 py-3.5 text-right font-mono">
                            {isCommunity ? (
                              <div>
                                <p className="font-semibold text-emerald-700">
                                  {formatPaiseToINR(p.operationalSupportCreditedPaise, {
                                    alwaysShowDecimals: true,
                                  })}
                                </p>
                                <p className="text-[10px] text-slate-500">
                                  of {formatPaiseToINR(p.operationalSupportAllocatedPaise)} (
                                  {p.operationalStage.replaceAll("_", " ")})
                                </p>
                              </div>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="px-6 py-3.5 text-right font-mono">
                            {isCommunity ? (
                              <div>
                                <p className="font-semibold text-emerald-700">
                                  {formatPaiseToINR(p.completionReleaseCreditedPaise, {
                                    alwaysShowDecimals: true,
                                  })}
                                </p>
                                <p className="text-[10px] text-slate-500">
                                  of {formatPaiseToINR(p.completionReleaseAllocatedPaise)} (
                                  {p.completionStage.replaceAll("_", " ")})
                                </p>
                              </div>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="px-6 py-3.5 text-right font-mono font-semibold text-slate-900">
                            {isCommunity
                              ? formatPaiseToINR(p.remainingExpectedPaise, {
                                  alwaysShowDecimals: true,
                                })
                              : "—"}
                          </td>
                          <td className="px-6 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedIssueId(p.issueId);
                              }}
                              aria-label={`Inspect financials for ${p.title}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>View</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </Table>
                  {projectTotalPages > 1 && (
                    <Pagination
                      currentPage={projectPage}
                      totalPages={projectTotalPages}
                      totalItems={projectTotalItems}
                      startIndex={(projectPage - 1) * PAGE_SIZE}
                      endIndex={Math.min(projectPage * PAGE_SIZE, projectTotalItems)}
                      onPageChange={setProjectPage}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* Section D: Immutable Wallet Transaction History */}
        {activeTab === "transactions" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="lg:col-span-2">
                <SearchBar
                  value={txSearchInput}
                  onChange={setTxSearchInput}
                  placeholder="Search transactions by project, ref or description..."
                />
              </div>
              <FilterSelect
                value={txTypeFilter}
                onChange={(v) => {
                  setTxTypeFilter(
                    v as "ALL" | "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE"
                  );
                  setTxPage(1);
                }}
                options={[
                  { value: "ALL", label: "All Types" },
                  { value: "OPERATIONAL_SUPPORT", label: "Operational Support" },
                  { value: "COMPLETION_RELEASE", label: "Completion Release" },
                ]}
              />
              <FilterSelect
                value={txStatusFilter}
                onChange={(v) => {
                  setTxStatusFilter(v as "ALL" | "COMPLETED");
                  setTxPage(1);
                }}
                options={[
                  { value: "ALL", label: "All Statuses" },
                  { value: "COMPLETED", label: "Completed" },
                ]}
              />
              <input
                type="date"
                aria-label="Filter transactions start date"
                value={txStartDate}
                onChange={(e) => {
                  setTxStartDate(e.target.value);
                  setTxPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700"
              />
              <input
                type="date"
                aria-label="Filter transactions end date"
                value={txEndDate}
                onChange={(e) => {
                  setTxEndDate(e.target.value);
                  setTxPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700"
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
              {txLoading ? (
                <div className="py-12">
                  <LoadingState message="Loading wallet transaction ledger..." />
                </div>
              ) : txError ? (
                <div className="p-6 space-y-2">
                  <ErrorState message={txError} />
                  <button
                    type="button"
                    onClick={fetchTransactions}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : transactions.length === 0 ? (
                <div className="py-10">
                  <EmptyState message="No wallet transactions found for the selected filters." />
                </div>
              ) : (
                <>
                  <div className="divide-y divide-slate-100">
                    {transactions.map((tx) => (
                      <div
                        key={tx.id}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs"
                      >
                        <div className="flex items-start gap-3">
                          <div className="rounded-full bg-emerald-50 p-2 text-emerald-600 shrink-0">
                            <ArrowDownLeft className="h-4 w-4" />
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900">
                              {tx.issueTitle || "Civic Project"}
                            </p>
                            <p className="text-slate-600 mt-0.5">{tx.description}</p>
                            <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500">
                              <span className="font-mono text-slate-600">Ref: {tx.id}</span>
                              <span>•</span>
                              <span className="font-medium text-slate-700">
                                {tx.type.replaceAll("_", " ")} ({tx.direction})
                              </span>
                              <span>•</span>
                              <span>{formatScheduledDateTime(tx.createdAt)}</span>
                              <span>•</span>
                              <StatusBadge status={tx.status} className="text-[10px] py-0" />
                            </div>
                          </div>
                        </div>
                        <span className="font-bold text-emerald-700 font-mono text-sm shrink-0">
                          +{formatPaiseToINR(tx.amountPaise, { alwaysShowDecimals: true })}
                        </span>
                      </div>
                    ))}
                  </div>
                  {txTotalPages > 1 && (
                    <Pagination
                      currentPage={txPage}
                      totalPages={txTotalPages}
                      totalItems={txTotalItems}
                      startIndex={(txPage - 1) * PAGE_SIZE}
                      endIndex={Math.min(txPage * PAGE_SIZE, txTotalItems)}
                      onPageChange={setTxPage}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        )}

        <ProjectFinancialDetailModal
          issueId={selectedIssueId}
          onClose={() => setSelectedIssueId(null)}
        />
      </div>
    </ProviderLayout>
  );
};
