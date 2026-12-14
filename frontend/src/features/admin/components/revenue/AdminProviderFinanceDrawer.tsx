import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { X, AlertTriangle, ExternalLink, Wallet } from "lucide-react";
import { AdminLoadingState, AdminErrorState } from "../index";
import { StatusBadge } from "../../../../components/UI/StatusBadge";
import { adminRevenueService } from "../../services/adminRevenueService";
import type { AdminProviderFinanceDetail } from "../../types/adminRevenueTypes";
import { formatPaiseToINR } from "../../../../utils/currency";
import { formatScheduledDateTime } from "../../../../utils/date";

interface AdminProviderFinanceDrawerProps {
  providerUserId: string | null;
  onClose: () => void;
}

export const AdminProviderFinanceDrawer: React.FC<AdminProviderFinanceDrawerProps> = ({
  providerUserId,
  onClose,
}) => {
  const [detail, setDetail] = useState<AdminProviderFinanceDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!providerUserId) {
      setDetail(null);
      return;
    }

    const controller = new AbortController();
    let mounted = true;
    const load = async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await adminRevenueService.getProviderDetail(
          providerUserId,
          controller.signal
        );
        if (mounted) setDetail(res);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === "CanceledError") return;
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data
            ?.message || "Failed to load provider financial breakdown.";
        if (mounted) setError(msg);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void load();
    return () => {
      mounted = false;
      controller.abort();
    };
  }, [providerUserId]);

  useEffect(() => {
    if (!providerUserId) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [providerUserId, onClose]);

  if (!providerUserId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="provider-finance-drawer-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Wallet className="h-4 w-4 text-emerald-600 shrink-0" />
            <div className="min-w-0">
              <h2
                id="provider-finance-drawer-title"
                className="text-base font-semibold text-slate-900 truncate"
              >
                Provider Financial Overview (Read-Only)
              </h2>
              <p className="text-[11px] text-slate-500 font-mono truncate">
                User ID: {providerUserId}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close provider financial drawer"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {loading ? (
            <AdminLoadingState message="Loading provider financials..." />
          ) : error ? (
            <AdminErrorState message={error} />
          ) : detail ? (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {detail.provider.providerName}
                  </h3>
                  <p className="text-slate-500">
                    {detail.provider.fullName}
                    {detail.provider.providerType ? ` • ${detail.provider.providerType}` : ""}
                  </p>
                </div>

                <Link
                  to="/admin/provider-releases"
                  onClick={onClose}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 shrink-0"
                >
                  <span>Open Provider Releases</span>
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>

              {detail.walletReconciliationWarnings.length > 0 && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-red-900 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
                    <span>Wallet / Release Reconciliation Warnings</span>
                  </div>
                  {detail.walletReconciliationWarnings.map((w, idx) => (
                    <p key={idx}>{w}</p>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3.5">
                  <p className="text-emerald-800 font-medium">Stored Wallet Balance</p>
                  <p className="text-base font-bold font-mono text-emerald-800 mt-0.5">
                    {formatPaiseToINR(detail.provider.currentWalletBalancePaise, {
                      alwaysShowDecimals: true,
                    })}
                  </p>
                  <p className="text-[11px] text-emerald-700 mt-0.5">
                    {detail.provider.isWalletReconciled
                      ? "Reconciled with transactions"
                      : `Calculated tx sum: ${formatPaiseToINR(
                          detail.provider.expectedWalletBalancePaise,
                          { alwaysShowDecimals: true }
                        )}`}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                  <p className="text-slate-500 font-medium">Expected Remaining Releases</p>
                  <p className="text-base font-bold font-mono text-slate-900 mt-0.5">
                    {formatPaiseToINR(detail.provider.expectedRemainingReleasesPaise, {
                      alwaysShowDecimals: true,
                    })}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Selected budgets:{" "}
                    {formatPaiseToINR(detail.provider.totalSelectedCommunityBudgetPaise)}
                  </p>
                </div>
              </div>

              {/* Project-wise Breakdown */}
              <div className="rounded-lg border border-slate-200 overflow-hidden">
                <div className="bg-slate-50 px-4 py-2.5 font-semibold text-slate-800 border-b border-slate-200">
                  Selected Projects ({detail.projects.length})
                </div>
                {detail.projects.length === 0 ? (
                  <p className="p-4 text-slate-500">No selected projects found.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {detail.projects.map((p) => (
                      <li key={p.issueId} className="px-4 py-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{p.title}</span>
                          <StatusBadge status={p.status} className="text-[10px] py-0.5" />
                        </div>
                        {p.fundingType === "COMMUNITY_FUNDING" ? (
                          <p className="text-[11px] text-slate-600 font-mono">
                            Budget: {formatPaiseToINR(p.providerBudgetPaise)} • Op:{" "}
                            {formatPaiseToINR(p.operationalSupportCreditedPaise)} • Comp:{" "}
                            {formatPaiseToINR(p.completionReleaseCreditedPaise)} • Rem:{" "}
                            {formatPaiseToINR(p.remainingExpectedPaise)}
                          </p>
                        ) : (
                          <p className="text-[11px] text-slate-500">NGO Own-Funded</p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Recent Immutable Transactions */}
              <div className="rounded-lg border border-slate-200 overflow-hidden">
                <div className="bg-slate-50 px-4 py-2.5 font-semibold text-slate-800 border-b border-slate-200">
                  Recent Wallet Transactions
                </div>
                {detail.recentTransactions.length === 0 ? (
                  <p className="p-4 text-slate-500">No wallet transactions recorded yet.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {detail.recentTransactions.map((tx) => (
                      <li key={tx.id} className="px-4 py-2.5 flex justify-between gap-3">
                        <div>
                          <p className="font-medium text-slate-900">{tx.issueTitle}</p>
                          <p className="text-[11px] text-slate-500">
                            {tx.type.replaceAll("_", " ")} •{" "}
                            {formatScheduledDateTime(tx.createdAt)}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-emerald-700 shrink-0">
                          +{formatPaiseToINR(tx.amountPaise, { alwaysShowDecimals: true })}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
