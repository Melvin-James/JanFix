import React, { useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Info, RefreshCw, Clock, CheckCircle2, Wallet } from "lucide-react";
import { AdminPageHeader } from "../components";
import {
  adminExecutionService,
  type AdminProviderReleasesSummary,
} from "../services/adminExecutionService";
import { formatPaiseToINR } from "../utils/currency";
import { ReadyToReleaseTab } from "../components/provider-releases/ReadyToReleaseTab";
import { AwaitingCompletionTab } from "../components/provider-releases/AwaitingCompletionTab";
import { ReleaseHistoryTab } from "../components/provider-releases/ReleaseHistoryTab";

export type ProviderReleasesTabKey = "ready" | "awaiting" | "history";

function parseTabParam(raw: string | null): ProviderReleasesTabKey {
  if (raw === "awaiting" || raw === "history") return raw;
  return "ready";
}

export const AdminProviderReleasesPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseTabParam(searchParams.get("tab"));

  const [summary, setSummary] = useState<AdminProviderReleasesSummary | null>(
    null
  );
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [readyRefreshSignal, setReadyRefreshSignal] = useState(0);

  const summaryAbortRef = useRef<AbortController | null>(null);

  const fetchSummary = useCallback(async () => {
    summaryAbortRef.current?.abort();
    const controller = new AbortController();
    summaryAbortRef.current = controller;

    try {
      setSummaryLoading(true);
      setSummaryError(null);
      const data = await adminExecutionService.getProviderReleasesSummary(
        controller.signal
      );
      setSummary(data);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError") return;
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to load summary metrics.";
      setSummaryError(msg);
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSummary();
    return () => summaryAbortRef.current?.abort();
  }, [fetchSummary]);

  const handleSelectTab = (tab: ProviderReleasesTabKey) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("tab", tab);
    if (tab !== "ready") {
      nextParams.delete("issueId");
    }
    setSearchParams(nextParams, { replace: true });
  };

  const handleRefreshAll = () => {
    void fetchSummary();
    setRefreshSignal((prev) => prev + 1);
    setReadyRefreshSignal((prev) => prev + 1);
  };

  const handleReleaseSuccess = () => {
    void fetchSummary();
    setRefreshSignal((prev) => prev + 1);
  };

  const tabs: Array<{
    key: ProviderReleasesTabKey;
    label: string;
    count?: number;
  }> = [
    {
      key: "ready",
      label: "Ready to Release",
      count: summary?.readyToReleaseCount,
    },
    {
      key: "awaiting",
      label: "Awaiting Completion",
      count: summary?.awaitingCompletionCount,
    },
    {
      key: "history",
      label: "Release History",
      count: summary?.totalTransactionsCount,
    },
  ];

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <AdminPageHeader
          title="Provider Releases"
          description="Manage internal JanFix wallet allocations to selected service providers across operational support and completion approval."
          className="mb-0"
        />
        <button
          type="button"
          onClick={handleRefreshAll}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Internal Wallet Accounting Disclaimer */}
      <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 flex items-start gap-2.5 text-xs text-blue-900">
        <Info className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
        <span>
          Releases on this workspace credit the selected provider&apos;s internal JanFix wallet with immutable transaction records. They do not initiate external UPI or bank payouts.
        </span>
      </div>

      {/* Summary Cards */}
      {summaryError ? (
        <div className="rounded-xl border border-red-200 bg-red-50/50 px-4 py-3 text-xs text-red-700 flex items-center justify-between">
          <span>{summaryError}</span>
          <button
            type="button"
            onClick={fetchSummary}
            className="font-semibold underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                Ready to Release
              </p>
              <Clock className="h-4 w-4 text-indigo-600" />
            </div>
            <p className="text-2xl font-bold text-slate-900 mt-1 font-mono">
              {summaryLoading && !summary ? "—" : summary?.readyToReleaseCount ?? 0}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Eligible issues awaiting operational support allocation
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                Awaiting Completion
              </p>
              <CheckCircle2 className="h-4 w-4 text-amber-600" />
            </div>
            <p className="text-2xl font-bold text-slate-900 mt-1 font-mono">
              {summaryLoading && !summary ? "—" : summary?.awaitingCompletionCount ?? 0}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Projects with operational support released, awaiting final approval
            </p>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-2xs">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-emerald-800 uppercase tracking-wider">
                Total Released
              </p>
              <Wallet className="h-4 w-4 text-emerald-700" />
            </div>
            <p className="text-2xl font-bold text-emerald-800 mt-1 font-mono">
              {summaryLoading && !summary
                ? "—"
                : formatPaiseToINR(summary?.totalReleasedPaise ?? 0)}
            </p>
            <p className="text-[11px] text-emerald-700 mt-1">
              {summary
                ? `${summary.totalTransactionsCount} wallet credits (Op: ${formatPaiseToINR(summary.operationalSupportReleasedPaise)} • Final: ${formatPaiseToINR(summary.completionReleasePaise)})`
                : "Credited to internal provider wallets"}
            </p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="border-b border-slate-200">
        <div
          role="tablist"
          aria-label="Provider releases sections"
          className="flex flex-wrap gap-2 -mb-px"
        >
          {tabs.map((tab) => {
            const selected = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => handleSelectTab(tab.key)}
                className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                  selected
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300"
                }`}
              >
                <span>{tab.label}</span>
                {typeof tab.count === "number" && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      selected
                        ? "bg-blue-50 text-blue-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      <div role="tabpanel">
        {activeTab === "ready" && (
          <ReadyToReleaseTab
            refreshSignal={readyRefreshSignal}
            onReleaseSuccess={handleReleaseSuccess}
          />
        )}
        {activeTab === "awaiting" && (
          <AwaitingCompletionTab
            refreshSignal={refreshSignal}
            onDecisionSuccess={handleReleaseSuccess}
          />
        )}
        {activeTab === "history" && (
          <ReleaseHistoryTab refreshSignal={refreshSignal} />
        )}
      </div>
    </div>
  );
};

export default AdminProviderReleasesPage;
