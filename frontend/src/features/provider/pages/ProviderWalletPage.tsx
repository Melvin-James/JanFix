import React, { useEffect, useState, useCallback } from "react";
import { Wallet, ArrowDownLeft, Loader2, Info } from "lucide-react";
import toast from "react-hot-toast";
import ProviderLayout from "../components/workspace/ProviderLayout";
import {
  providerExecutionService,
  type ProviderWalletData,
  type ProviderWalletTransactionItem,
} from "../services/providerExecutionService";

export const ProviderWalletPage: React.FC = () => {
  const [wallet, setWallet] = useState<ProviderWalletData | null>(null);
  const [transactions, setTransactions] = useState<ProviderWalletTransactionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const fetchWallet = useCallback(async (targetPage: number) => {
    try {
      setLoading(true);
      const data = await providerExecutionService.getWallet(targetPage, 15);
      setWallet(data.wallet);
      setTransactions(data.transactions);
      setTotalPages(Math.max(1, data.totalPages));
    } catch {
      toast.error("Failed to load JanFix internal wallet.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWallet(page);
  }, [fetchWallet, page]);

  const formatINR = (paise = 0) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }).format(paise / 100);

  return (
    <ProviderLayout>
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Wallet className="h-5 w-5 text-emerald-600" />
          <span>JanFix Internal Wallet</span>
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Internal JanFix accounting ledger for operational support and completion releases.
        </p>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
        <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
        <span>
          This is an internal JanFix accounting wallet balance. Credits shown here represent allocated project funds and are not direct bank transfers.
        </span>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                Current Internal Wallet Balance
              </p>
              <p className="text-2xl font-bold text-emerald-700 mt-1 font-mono">
                {formatINR(wallet?.balancePaise ?? 0)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                Total Credited Amount
              </p>
              <p className="text-2xl font-bold text-slate-900 mt-1 font-mono">
                {formatINR(wallet?.totalCreditedPaise ?? 0)}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
            <div className="px-5 py-3.5 border-b border-slate-100 font-semibold text-sm text-slate-800">
              Transaction History
            </div>
            {transactions.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No wallet transactions recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 text-xs"
                  >
                    <div className="flex items-start gap-3">
                      <div className="rounded-full bg-emerald-50 p-2 text-emerald-600">
                        <ArrowDownLeft className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="font-semibold text-slate-900">
                          {tx.issueTitle || "Civic Project"}
                        </p>
                        <p className="text-slate-500 mt-0.5">{tx.description}</p>
                        <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400">
                          <span className="font-medium text-slate-600">{tx.type}</span>
                          <span>•</span>
                          <span>{new Date(tx.createdAt).toLocaleString("en-IN")}</span>
                          <span>•</span>
                          <span className="text-emerald-700 font-semibold">{tx.status}</span>
                        </div>
                      </div>
                    </div>
                    <span className="font-bold text-emerald-700 font-mono text-sm shrink-0">
                      +{formatINR(tx.amountPaise)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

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
        </>
      )}
    </div>
    </ProviderLayout>
  );
};
