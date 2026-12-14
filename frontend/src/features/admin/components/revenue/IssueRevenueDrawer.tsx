import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { X, AlertTriangle, ExternalLink, Info } from "lucide-react";
import { AdminLoadingState, AdminErrorState } from "../index";
import { StatusBadge } from "../../../../components/UI/StatusBadge";
import { adminRevenueService } from "../../services/adminRevenueService";
import type { AdminRevenueIssueDetail } from "../../types/adminRevenueTypes";
import { formatPaiseToINR } from "../../../../utils/currency";
import { formatScheduledDateTime } from "../../../../utils/date";

interface IssueRevenueDrawerProps {
  issueId: string | null;
  onClose: () => void;
}

export const IssueRevenueDrawer: React.FC<IssueRevenueDrawerProps> = ({
  issueId,
  onClose,
}) => {
  const [detail, setDetail] = useState<AdminRevenueIssueDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!issueId) {
      setDetail(null);
      return;
    }

    const controller = new AbortController();
    let mounted = true;
    const load = async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await adminRevenueService.getIssueDetail(issueId, controller.signal);
        if (mounted) setDetail(res);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === "CanceledError") return;
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data
            ?.message || "Failed to load issue financial breakdown.";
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
  }, [issueId]);

  useEffect(() => {
    if (!issueId) return;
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
  }, [issueId, onClose]);

  if (!issueId) return null;

  const isCommunity = detail?.fundingType === "COMMUNITY_FUNDING";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="issue-revenue-drawer-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-slate-50/70 shrink-0">
          <div className="min-w-0">
            <h2
              id="issue-revenue-drawer-title"
              className="text-base font-semibold text-slate-900 truncate"
            >
              Issue Financial Drill-Down
            </h2>
            <p className="text-[11px] text-slate-500 font-mono truncate">
              Issue ID: {issueId}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close issue revenue drawer"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {loading ? (
            <AdminLoadingState message="Loading issue revenue details..." />
          ) : error ? (
            <AdminErrorState message={error} />
          ) : detail ? (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={detail.status} className="text-[11px] py-0.5" />
                    <StatusBadge
                      status={detail.feeRecognitionStatus}
                      variant={
                        detail.feeRecognitionStatus === "EARNED"
                          ? "emerald"
                          : detail.feeRecognitionStatus === "POTENTIAL"
                          ? "indigo"
                          : "slate"
                      }
                      className="text-[11px] py-0.5"
                    />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{detail.title}</h3>
                  {detail.selectedProvider && (
                    <p className="text-slate-600">
                      Provider: <strong>{detail.selectedProvider.displayName}</strong>
                    </p>
                  )}
                </div>

                <Link
                  to={`/admin/issues/${detail.issueId}`}
                  onClick={onClose}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
                >
                  <span>Issue Page</span>
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>

              {detail.reconciliationWarnings.length > 0 && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-red-900 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
                    <span>Reconciliation Warnings</span>
                  </div>
                  {detail.reconciliationWarnings.map((w, idx) => (
                    <p key={idx}>{w}</p>
                  ))}
                </div>
              )}

              {!isCommunity ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 flex items-start gap-2 text-slate-700">
                  <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                  <span>
                    This is an <strong>NGO Own-Funded</strong> project. Community fundraising, 5% platform fees, and internal wallet splits are not applicable.
                  </span>
                </div>
              ) : (
                <>
                  {/* 1. Incoming Contributions Ledger */}
                  <section className="rounded-lg border border-slate-200 p-4 space-y-2">
                    <h4 className="font-semibold text-slate-900 uppercase tracking-wide text-[11px]">
                      1. Incoming Contributions (Donation Ledger)
                    </h4>
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <p className="text-slate-500">Successful Donations</p>
                        <p className="text-sm font-bold font-mono text-emerald-700 mt-0.5">
                          {formatPaiseToINR(detail.contributions.successfulDonationsTotalPaise, {
                            alwaysShowDecimals: true,
                          })}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {detail.contributions.successfulDonationsCount} confirmed donation
                          {detail.contributions.successfulDonationsCount === 1 ? "" : "s"}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Contribution Reversals</p>
                        <p className="text-sm font-bold font-mono text-slate-900 mt-0.5">
                          {formatPaiseToINR(
                            detail.contributions.recordedContributionReversalsPaise,
                            { alwaysShowDecimals: true }
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Reverses contribution ledger only
                        </p>
                      </div>
                    </div>
                  </section>

                  {/* 2. Platform Fee Allocation */}
                  <section className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 space-y-2">
                    <h4 className="font-semibold text-emerald-900 uppercase tracking-wide text-[11px]">
                      2. Platform Fee Allocation (5% Saved Snapshot)
                    </h4>
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <p className="text-emerald-800">Saved Platform Fee ({detail.platformFeeRatePercent}%)</p>
                        <p className="text-sm font-bold font-mono text-emerald-800 mt-0.5">
                          {formatPaiseToINR(detail.platformFeePaise, {
                            alwaysShowDecimals: true,
                          })}
                        </p>
                        <p className="text-[11px] text-emerald-700">
                          Status: {detail.feeRecognitionStatus}
                        </p>
                      </div>
                      <div>
                        <p className="text-emerald-800">Recorded Fee Reversals</p>
                        <p className="text-sm font-bold font-mono text-slate-900 mt-0.5">
                          {formatPaiseToINR(detail.recordedFeeReversalPaise, {
                            alwaysShowDecimals: true,
                          })}
                        </p>
                        {detail.recognitionDate && (
                          <p className="text-[11px] text-emerald-700">
                            Recognition: {formatScheduledDateTime(detail.recognitionDate)}
                            {detail.usedFallbackDate ? " (fallback)" : ""}
                          </p>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* 3. Provider Budget & Wallet Releases */}
                  <section className="rounded-lg border border-slate-200 p-4 space-y-3">
                    <h4 className="font-semibold text-slate-900 uppercase tracking-wide text-[11px]">
                      3. Provider Budget &amp; Wallet Allocations
                    </h4>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <p className="text-slate-500">Contracted Provider Budget</p>
                        <p className="font-mono font-bold text-slate-900">
                          {formatPaiseToINR(detail.providerBudgetPaise, {
                            alwaysShowDecimals: true,
                          })}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Total Wallet Credited</p>
                        <p className="font-mono font-bold text-emerald-700">
                          {formatPaiseToINR(detail.walletReleases.totalCreditedPaise, {
                            alwaysShowDecimals: true,
                          })}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">
                          Operational Support ({detail.fundingSnapshot.operationalSupportPercent}%)
                        </p>
                        <p className="font-mono text-slate-800">
                          Credited:{" "}
                          {formatPaiseToINR(
                            detail.walletReleases.operationalSupportCreditedPaise,
                            { alwaysShowDecimals: true }
                          )}{" "}
                          / {formatPaiseToINR(detail.fundingSnapshot.operationalSupportPaise)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">
                          Completion Release ({detail.fundingSnapshot.finalReleasePercent}%)
                        </p>
                        <p className="font-mono text-slate-800">
                          Credited:{" "}
                          {formatPaiseToINR(
                            detail.walletReleases.completionReleaseCreditedPaise,
                            { alwaysShowDecimals: true }
                          )}{" "}
                          / {formatPaiseToINR(detail.fundingSnapshot.finalReleasePaise)}
                        </p>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-600 border-t border-slate-100 pt-2">
                      Remaining Provider Allocation:{" "}
                      <strong className="font-mono text-slate-900">
                        {formatPaiseToINR(detail.walletReleases.remainingAllocationPaise, {
                          alwaysShowDecimals: true,
                        })}
                      </strong>
                    </p>

                    {detail.walletReleases.transactions.length > 0 && (
                      <ul className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
                        {detail.walletReleases.transactions.map((tx) => (
                          <li key={tx.id} className="py-2 space-y-0.5">
                            <div className="flex justify-between font-medium text-slate-900">
                              <span>{tx.type.replaceAll("_", " ")}</span>
                              <span className="font-mono text-emerald-700">
                                +{formatPaiseToINR(tx.amountPaise, { alwaysShowDecimals: true })}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 font-mono">
                              {tx.id} • {tx.releasedByName} •{" "}
                              {formatScheduledDateTime(tx.createdAt)}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
