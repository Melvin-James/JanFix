import React from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowDownLeft, Info, Wallet } from "lucide-react";
import { SectionHeader } from "../../../../components/UI/SectionHeader";
import { formatPaiseToINR } from "../../../../utils/currency";
import { formatScheduledDateTime } from "../../../../utils/date";
import type { ProviderDashboardFinancialSummary } from "../../types/providerDashboardTypes";

interface ProviderFinancialSummaryCardProps {
  summary: ProviderDashboardFinancialSummary;
}

export const ProviderFinancialSummaryCard: React.FC<ProviderFinancialSummaryCardProps> = ({
  summary,
}) => {
  return (
    <section className="space-y-3" aria-label="Financial summary">
      <SectionHeader
        icon={Wallet}
        iconClassName="text-emerald-600"
        title="Financial Summary"
        subtitle="Internal JanFix wallet allocations and expected milestone releases."
        actionTo="/provider/wallet"
        actionLabel="View Revenue & Wallet"
      />

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-4">
        {!summary.isReconciled && summary.reconciliationWarnings.length > 0 && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
          >
            <AlertTriangle className="size-4 shrink-0 text-amber-600 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold">Wallet Reconciliation Notice</p>
              <p className="mt-0.5">{summary.reconciliationWarnings[0]}</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
            <p className="text-[11px] font-medium text-slate-500">Internal Wallet Balance</p>
            <p className="mt-1 text-lg font-bold font-mono text-emerald-700">
              {formatPaiseToINR(summary.walletBalancePaise, { alwaysShowDecimals: true })}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {summary.completedWalletTransactionsCount}{" "}
              {summary.completedWalletTransactionsCount === 1 ? "credit" : "credits"}
            </p>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
            <p className="text-[11px] font-medium text-slate-500">Total Credited</p>
            <p className="mt-1 text-lg font-bold font-mono text-slate-900">
              {formatPaiseToINR(summary.totalCreditedPaise, { alwaysShowDecimals: true })}
            </p>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
            <p className="text-[11px] font-medium text-slate-500">Expected Remaining Releases</p>
            <p className="mt-1 text-lg font-bold font-mono text-indigo-700">
              {formatPaiseToINR(summary.expectedRemainingReleasesPaise, {
                alwaysShowDecimals: true,
              })}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-700">Recent Wallet Credits</h3>
            <Link
              to="/provider/wallet?tab=transactions"
              className="text-[11px] font-medium text-blue-600 hover:underline"
            >
              All transactions
            </Link>
          </div>

          {summary.recentTransactions.length === 0 ? (
            <p className="rounded-lg border border-slate-100 bg-slate-50/50 px-3 py-4 text-center text-xs text-slate-500">
              No wallet credits recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-100">
              {summary.recentTransactions.map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                      <ArrowDownLeft className="size-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800 truncate">{tx.issueTitle}</p>
                      <p className="text-[11px] text-slate-400">
                        {tx.type === "OPERATIONAL_SUPPORT"
                          ? "Operational Support"
                          : "Completion Release"}{" "}
                        • {formatScheduledDateTime(tx.createdAt)}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono font-semibold text-emerald-700">
                    +{formatPaiseToINR(tx.amountPaise, { alwaysShowDecimals: true })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
          <Info className="size-3.5 shrink-0 text-slate-500" aria-hidden="true" />
          <span>{summary.disclaimer}</span>
        </div>
      </div>
    </section>
  );
};
