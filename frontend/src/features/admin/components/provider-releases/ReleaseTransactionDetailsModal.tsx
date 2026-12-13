import React, { useEffect } from "react";
import { Link } from "react-router-dom";
import { X, ExternalLink, Wallet, Info } from "lucide-react";
import type { AdminReleaseHistoryItem } from "../../services/adminExecutionService";
import { formatDate } from "../../../../utils/date";
import { formatPaiseToINR } from "../../utils/currency";

interface ReleaseTransactionDetailsModalProps {
  transaction: AdminReleaseHistoryItem | null;
  onClose: () => void;
}

export const ReleaseTransactionDetailsModal: React.FC<
  ReleaseTransactionDetailsModalProps
> = ({ transaction, onClose }) => {
  useEffect(() => {
    if (!transaction) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [transaction, onClose]);

  if (!transaction) return null;

  const isOperational = transaction.type === "OPERATIONAL_SUPPORT";

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-details-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
              <Wallet className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="tx-details-modal-title"
                className="text-base font-semibold text-slate-900"
              >
                Wallet Release Transaction Details
              </h2>
              <p className="text-xs text-slate-500">
                Read-only internal JanFix wallet credit record
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close transaction details"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-emerald-800">
                {isOperational ? "Operational Support" : "Completion Release"}
              </p>
              <p className="text-xl font-bold font-mono text-emerald-700 mt-0.5">
                {formatPaiseToINR(transaction.amountPaise)}
              </p>
            </div>
            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-700">
              Credited to Wallet ({transaction.status})
            </span>
          </div>

          <dl className="divide-y divide-slate-100 text-xs">
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-slate-500">Wallet Transaction Ref</dt>
              <dd className="font-mono text-slate-900 text-right break-all">
                {transaction.id}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-slate-500">Timestamp</dt>
              <dd className="font-medium text-slate-900 text-right">
                {formatDate(transaction.createdAt)}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-slate-500">Provider</dt>
              <dd className="font-semibold text-slate-900 text-right">
                {transaction.provider.displayName}
                {transaction.provider.providerType
                  ? ` (${transaction.provider.providerType})`
                  : ""}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-slate-500">Issue</dt>
              <dd className="font-semibold text-slate-900 text-right">
                <Link
                  to={`/admin/issues/${transaction.issue.id}`}
                  className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                >
                  <span>{transaction.issue.title}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </Link>
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-slate-500">Selected Proposal Ref</dt>
              <dd className="font-mono text-slate-800 text-right break-all">
                {transaction.proposalId}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-slate-500">Authorized By</dt>
              <dd className="font-semibold text-slate-900 text-right">
                {transaction.releasedBy.fullName}
              </dd>
            </div>
            <div className="py-2 space-y-1">
              <dt className="text-slate-500">Description</dt>
              <dd className="text-slate-800">{transaction.description}</dd>
            </div>
          </dl>

          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 flex items-start gap-2 text-[11px] text-blue-900">
            <Info className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
            <span>
              This immutable record reflects an internal JanFix wallet allocation. It does not represent an external bank transfer or UPI payout.
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <Link
            to={`/admin/issues/${transaction.issue.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700"
          >
            <span>View Related Issue</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
