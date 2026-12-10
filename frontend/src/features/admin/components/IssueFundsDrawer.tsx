import React, { useEffect, useRef, useState, useCallback } from "react";
import { X, Loader2, RefreshCw, IndianRupee, User } from "lucide-react";
import {
  adminFundsService,
  type IssueContributionTransaction,
  type JanFixFundsIssueGroup,
} from "../services/adminFundsService";

interface IssueFundsDrawerProps {
  issue: JanFixFundsIssueGroup | null;
  onClose: () => void;
}

const TX_PAGE_SIZE = 15;

export const IssueFundsDrawer: React.FC<IssueFundsDrawerProps> = ({
  issue,
  onClose,
}) => {
  const [transactions, setTransactions] = useState<IssueContributionTransaction[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeIssueIdRef = useRef<string | null>(null);

  const formatINR = (paise: number) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(paise / 100);

  const fetchPage = useCallback(
    async (issueId: string, targetPage: number, append: boolean) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        if (append) setLoadingMore(true);
        else setLoading(true);
        setError(null);

        const data = await adminFundsService.getIssueTransactions(
          issueId,
          { page: targetPage, pageSize: TX_PAGE_SIZE },
          controller.signal
        );

        if (activeIssueIdRef.current !== issueId) return;

        setTransactions((prev) => {
          if (!append) return data.transactions;
          const existingIds = new Set(prev.map((t) => t.id));
          const next = data.transactions.filter((t) => !existingIds.has(t.id));
          return [...prev, ...next];
        });
        setPage(data.page);
        setTotalPages(Math.max(1, data.totalPages));
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === "CanceledError") return;
        if (activeIssueIdRef.current !== issueId) return;
        setError("Failed to load contribution transactions.");
      } finally {
        if (activeIssueIdRef.current === issueId) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!issue) {
      activeIssueIdRef.current = null;
      return;
    }
    activeIssueIdRef.current = issue.id;
    setTransactions([]);
    setPage(1);
    setTotalPages(1);
    fetchPage(issue.id, 1, false);

    return () => {
      abortRef.current?.abort();
    };
  }, [issue, fetchPage]);

  // Escape key & background scroll lock
  useEffect(() => {
    if (!issue) return;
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
  }, [issue, onClose]);

  // Infinite scroll observer
  useEffect(() => {
    if (!issue || !sentinelRef.current) return;
    if (loading || loadingMore || page >= totalPages) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !loadingMore && page < totalPages) {
          fetchPage(issue.id, page + 1, true);
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [issue, loading, loadingMore, page, totalPages, fetchPage]);

  if (!issue) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Contribution transactions for ${issue.title}`}
    >
      <div className="relative w-full max-w-lg bg-white h-full shadow-2xl flex flex-col">
        {/* Sticky Header */}
        <div className="border-b border-slate-200 px-6 py-4 flex items-start justify-between gap-4 bg-slate-50/80">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-semibold text-emerald-700 uppercase tracking-wider">
              <IndianRupee className="h-3.5 w-3.5" />
              <span>Contribution Received Ledger</span>
            </div>
            <h2 className="text-base font-bold text-slate-900 truncate mt-0.5">
              {issue.title}
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 mt-1">
              {issue.categoryName && <span>{issue.categoryName}</span>}
              <span>•</span>
              <span className="font-medium text-slate-800">{issue.status}</span>
              <span>•</span>
              <span>
                Raised: <strong className="text-emerald-700">{formatINR(issue.amountRaisedPaise)}</strong> /{" "}
                {formatINR(issue.fundingTargetPaise)}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => fetchPage(issue.id, 1, false)}
              title="Refresh transactions"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/60 cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/60 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Transaction List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 space-y-2">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => fetchPage(issue.id, 1, false)}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : transactions.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No successful contributions recorded for this issue yet.
            </div>
          ) : (
            <>
              {transactions.map((tx) => (
                <div
                  key={tx.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-8 w-8 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                      <User className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {tx.isAnonymous ? "Anonymous Contributor" : tx.donorName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {new Date(tx.paidAt).toLocaleString("en-IN")} • {tx.status}
                      </p>
                      {tx.referenceId && (
                        <p className="text-[10px] text-slate-400 font-mono truncate">
                          Ref: {tx.referenceId}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="font-bold text-emerald-700 font-mono text-sm shrink-0">
                    +{formatINR(tx.amountPaise)}
                  </span>
                </div>
              ))}

              <div ref={sentinelRef} className="h-4 flex items-center justify-center">
                {loadingMore && (
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
