import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  X,
  AlertTriangle,
  Wallet,
  ExternalLink,
  CheckCircle2,
  Clock,
  Info,
} from "lucide-react";
import { StatusBadge } from "../../../../components/UI/StatusBadge";
import { LoadingState } from "../../../../components/UI/LoadingState";
import { ErrorState } from "../../../../components/UI/ErrorState";
import { providerExecutionService } from "../../services/providerExecutionService";
import type { ProviderProjectFinancialDetail } from "../../types/providerRevenueTypes";
import { formatPaiseToINR } from "../../../../utils/currency";
import { formatDate, formatScheduledDateTime } from "../../../../utils/date";

interface ProjectFinancialDetailModalProps {
  issueId: string | null;
  onClose: () => void;
}

export const ProjectFinancialDetailModal: React.FC<ProjectFinancialDetailModalProps> = ({
  issueId,
  onClose,
}) => {
  const [detail, setDetail] = useState<ProviderProjectFinancialDetail | null>(null);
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
        const data = await providerExecutionService.getRevenueProjectDetail(
          issueId,
          controller.signal
        );
        if (mounted) setDetail(data);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === "CanceledError") return;
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data
            ?.message || "Failed to load project financial details.";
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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [issueId, onClose]);

  if (!issueId) return null;

  const isCommunity = detail?.fundingType === "COMMUNITY_FUNDING";

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="provider-project-finance-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl bg-white shadow-xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Wallet className="h-4 w-4 text-emerald-600 shrink-0" />
            <div className="min-w-0">
              <h2
                id="provider-project-finance-title"
                className="text-base font-semibold text-slate-900 truncate"
              >
                Project Financial Breakdown
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                Issue Ref: {issueId}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close project financial detail"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          {loading ? (
            <LoadingState message="Loading project financial snapshot..." />
          ) : error ? (
            <ErrorState message={error} />
          ) : detail ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={detail.status} className="text-[11px] py-0.5" />
                    {detail.executionStatus && (
                      <StatusBadge
                        status={detail.executionStatus}
                        className="text-[11px] py-0.5"
                      />
                    )}
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      {isCommunity ? "Community Funded" : "NGO Own-Funded"}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{detail.title}</h3>
                  {detail.locationSummary && (
                    <p className="text-slate-500">{detail.locationSummary}</p>
                  )}
                </div>

                <Link
                  to={`/provider/issues/${detail.issueId}`}
                  onClick={onClose}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
                >
                  <span>View Issue</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>

              {detail.reconciliationWarnings.length > 0 && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-red-900 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
                    <span>Reconciliation Anomaly Detected</span>
                  </div>
                  {detail.reconciliationWarnings.map((w, i) => (
                    <p key={i} className="text-xs">
                      {w}
                    </p>
                  ))}
                </div>
              )}

              {!isCommunity ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 flex items-start gap-2.5 text-slate-700">
                  <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                  <span>
                    This project was submitted under <strong>NGO Own-Funding</strong>. JanFix does not apply community fundraising, 5% platform fee collection, or 20/80 internal wallet release splits to self-funded projects.
                  </span>
                </div>
              ) : (
                <>
                  {/* Saved Snapshot Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
                      <p className="text-slate-500 font-medium">Selected Project Budget</p>
                      <p className="mt-1 text-base font-bold font-mono text-slate-900">
                        {formatPaiseToINR(detail.fundingSnapshot.providerBudgetPaise, {
                          alwaysShowDecimals: true,
                        })}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Selected {formatDate(detail.fundingSnapshot.selectedAt)}
                      </p>
                    </div>

                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3.5">
                      <p className="text-emerald-800 font-medium">Total Credited to Wallet</p>
                      <p className="mt-1 text-base font-bold font-mono text-emerald-700">
                        {formatPaiseToINR(detail.totalCreditedPaise, {
                          alwaysShowDecimals: true,
                        })}
                      </p>
                      <p className="text-[11px] text-emerald-700 mt-0.5">
                        Op: {formatPaiseToINR(detail.operationalSupportCreditedPaise)} • Comp:{" "}
                        {formatPaiseToINR(detail.completionReleaseCreditedPaise)}
                      </p>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                      <p className="text-slate-500 font-medium">Remaining Expected</p>
                      <p className="mt-1 text-base font-bold font-mono text-slate-900">
                        {formatPaiseToINR(detail.remainingExpectedPaise, {
                          alwaysShowDecimals: true,
                        })}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Target raised: {formatPaiseToINR(detail.fundingSnapshot.amountRaisedPaise)} /{" "}
                        {formatPaiseToINR(detail.fundingSnapshot.fundingTargetPaise)}
                      </p>
                    </div>
                  </div>

                  {/* Release Split Table */}
                  <div className="rounded-lg border border-slate-200 overflow-hidden">
                    <div className="bg-slate-50 px-4 py-2.5 font-semibold text-slate-800 border-b border-slate-200">
                      Release Split &amp; Status ({detail.fundingSnapshot.operationalSupportPercent}/
                      {detail.fundingSnapshot.finalReleasePercent})
                    </div>
                    <div className="divide-y divide-slate-100">
                      <div className="px-4 py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          {detail.operationalStage === "CREDITED" ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                          ) : (
                            <Clock className="h-4 w-4 text-amber-600 shrink-0" />
                          )}
                          <div>
                            <p className="font-semibold text-slate-900">
                              Operational Support ({detail.fundingSnapshot.operationalSupportPercent}%)
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Stage: {detail.operationalStage.replaceAll("_", " ")}
                              {detail.fundingSnapshot.operationalSupportReleasedAt
                                ? ` • Released ${formatScheduledDateTime(
                                    detail.fundingSnapshot.operationalSupportReleasedAt
                                  )}`
                                : ""}
                            </p>
                          </div>
                        </div>
                        <div className="text-right font-mono">
                          <p className="font-bold text-slate-900">
                            {formatPaiseToINR(detail.operationalSupportAllocatedPaise, {
                              alwaysShowDecimals: true,
                            })}
                          </p>
                          <p className="text-[11px] text-emerald-700">
                            Credited:{" "}
                            {formatPaiseToINR(detail.operationalSupportCreditedPaise, {
                              alwaysShowDecimals: true,
                            })}
                          </p>
                        </div>
                      </div>

                      <div className="px-4 py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          {detail.completionStage === "CREDITED" ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                          ) : (
                            <Clock className="h-4 w-4 text-amber-600 shrink-0" />
                          )}
                          <div>
                            <p className="font-semibold text-slate-900">
                              Completion Release ({detail.fundingSnapshot.finalReleasePercent}%)
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Stage: {detail.completionStage.replaceAll("_", " ")}
                              {detail.fundingSnapshot.finalReleaseCreditedAt
                                ? ` • Released ${formatScheduledDateTime(
                                    detail.fundingSnapshot.finalReleaseCreditedAt
                                  )}`
                                : ""}
                            </p>
                          </div>
                        </div>
                        <div className="text-right font-mono">
                          <p className="font-bold text-slate-900">
                            {formatPaiseToINR(detail.completionReleaseAllocatedPaise, {
                              alwaysShowDecimals: true,
                            })}
                          </p>
                          <p className="text-[11px] text-emerald-700">
                            Credited:{" "}
                            {formatPaiseToINR(detail.completionReleaseCreditedPaise, {
                              alwaysShowDecimals: true,
                            })}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Proposal Budget Items */}
              {detail.selectedProposal.budgetItems.length > 0 && (
                <div className="rounded-lg border border-slate-200 overflow-hidden">
                  <div className="bg-slate-50 px-4 py-2.5 font-semibold text-slate-800 border-b border-slate-200">
                    Selected Proposal Budget Items (Proposal ID: {detail.selectedProposal.id})
                  </div>
                  <ul className="divide-y divide-slate-100">
                    {detail.selectedProposal.budgetItems.map((item, idx) => (
                      <li
                        key={item.id || idx}
                        className="px-4 py-2.5 flex items-center justify-between gap-3"
                      >
                        <span className="text-slate-700">{item.heading}</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatPaiseToINR(item.amountPaise, { alwaysShowDecimals: true })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Wallet Release Transactions */}
              <div className="rounded-lg border border-slate-200 overflow-hidden">
                <div className="bg-slate-50 px-4 py-2.5 font-semibold text-slate-800 border-b border-slate-200">
                  Recorded Wallet Release Events
                </div>
                {detail.releaseTransactions.length === 0 ? (
                  <p className="p-4 text-slate-500">
                    No internal wallet credits have been released for this project yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {detail.releaseTransactions.map((tx) => (
                      <li key={tx.id} className="px-4 py-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {tx.type.replaceAll("_", " ")} ({tx.status})
                          </span>
                          <span className="font-mono font-bold text-emerald-700">
                            +{formatPaiseToINR(tx.amountPaise, { alwaysShowDecimals: true })}
                          </span>
                        </div>
                        <p className="text-slate-600">{tx.description}</p>
                        <p className="text-[11px] text-slate-400 font-mono">
                          Tx: {tx.id} • Released by {tx.releasedByName} •{" "}
                          {formatScheduledDateTime(tx.createdAt)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>,
    document.body
  );
};
