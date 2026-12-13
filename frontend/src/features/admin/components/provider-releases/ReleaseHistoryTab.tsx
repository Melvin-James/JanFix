import React, { useState, useEffect, useCallback, useRef } from "react";
import { Eye } from "lucide-react";
import toast from "react-hot-toast";
import {
  AdminSearchBar,
  AdminFilterSelect,
  AdminFilterBar,
  AdminTable,
  AdminActionButton,
  AdminPagination,
  AdminLoadingState,
  AdminErrorState,
  AdminEmptyState,
} from "../index";
import {
  adminExecutionService,
  type AdminReleaseHistoryItem,
} from "../../services/adminExecutionService";
import { formatDate } from "../../../../utils/date";
import { formatPaiseToINR } from "../../utils/currency";
import { ReleaseTransactionDetailsModal } from "./ReleaseTransactionDetailsModal";

const PAGE_SIZE = 10;

interface ReleaseHistoryTabProps {
  refreshSignal?: number;
}

export const ReleaseHistoryTab: React.FC<ReleaseHistoryTabProps> = ({
  refreshSignal = 0,
}) => {
  const [transactions, setTransactions] = useState<AdminReleaseHistoryItem[]>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [releaseType, setReleaseType] = useState<
    "ALL" | "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE"
  >("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "COMPLETED">("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [selectedTx, setSelectedTx] =
    useState<AdminReleaseHistoryItem | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchHistory = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    try {
      setLoading(true);
      setError(null);

      const data = await adminExecutionService.getReleaseHistory(
        {
          page,
          pageSize: PAGE_SIZE,
          search: debouncedSearch || undefined,
          type: releaseType,
          status: statusFilter,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        },
        controller.signal
      );

      if (seqRef.current === seq) {
        setTransactions(data.transactions);
        setTotalItems(data.pagination?.totalItems ?? data.transactions.length);
        setTotalPages(Math.max(1, data.pagination?.totalPages ?? 1));
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError") return;
      if (seqRef.current !== seq) return;

      const axiosErr = err as {
        response?: { status?: number; data?: { message?: string } };
      };
      if (axiosErr?.response?.status === 429) {
        toast.error("Too many requests. Please wait a moment and try again.");
      }
      setError(
        axiosErr?.response?.data?.message ||
          "Failed to load provider release history."
      );
    } finally {
      if (seqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [page, debouncedSearch, releaseType, statusFilter, startDate, endDate]);

  useEffect(() => {
    fetchHistory();
    return () => abortRef.current?.abort();
  }, [fetchHistory, refreshSignal]);

  const hasFilters = Boolean(
    debouncedSearch ||
      releaseType !== "ALL" ||
      statusFilter !== "ALL" ||
      startDate ||
      endDate
  );

  const handleClearFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setReleaseType("ALL");
    setStatusFilter("ALL");
    setStartDate("");
    setEndDate("");
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <AdminFilterBar className="flex-wrap">
        <div className="flex-1 min-w-[220px]">
          <AdminSearchBar
            value={searchInput}
            onChange={setSearchInput}
            placeholder="Search by issue title or provider..."
          />
        </div>

        <AdminFilterSelect
          value={releaseType}
          onChange={(val) => {
            setReleaseType(
              val as "ALL" | "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE"
            );
            setPage(1);
          }}
          options={[
            { value: "ALL", label: "All Release Types" },
            { value: "OPERATIONAL_SUPPORT", label: "Operational Support" },
            { value: "COMPLETION_RELEASE", label: "Completion Release" },
          ]}
        />

        <AdminFilterSelect
          value={statusFilter}
          onChange={(val) => {
            setStatusFilter(val as "ALL" | "COMPLETED");
            setPage(1);
          }}
          options={[
            { value: "ALL", label: "All Wallet Statuses" },
            { value: "COMPLETED", label: "Credited (Completed)" },
          ]}
        />

        <div className="flex items-center gap-2">
          <input
            type="date"
            aria-label="Filter from date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-700 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            aria-label="Filter to date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-700 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
        </div>

        {hasFilters && (
          <button
            type="button"
            onClick={handleClearFilters}
            className="h-10 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            Clear
          </button>
        )}
      </AdminFilterBar>

      {loading && transactions.length === 0 ? (
        <AdminLoadingState message="Loading wallet release history..." />
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50/40">
          <AdminErrorState message={error} />
          <div className="px-6 pb-4">
            <button
              type="button"
              onClick={fetchHistory}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Retry
            </button>
          </div>
        </div>
      ) : transactions.length === 0 ? (
        <AdminEmptyState
          message={
            hasFilters
              ? "No wallet release transactions match your filters."
              : "No provider wallet allocations have been recorded yet."
          }
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <AdminTable
            columns={[
              "Date",
              "Provider",
              "Issue",
              "Release type",
              { header: "Amount", align: "right" },
              "Status",
              "Released by",
              { header: "Action", align: "right" },
            ]}
          >
            {transactions.map((tx) => {
              const isOperational = tx.type === "OPERATIONAL_SUPPORT";
              return (
                <tr key={tx.id} className="hover:bg-slate-50/60">
                  <td className="px-6 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                    {formatDate(tx.createdAt)}
                  </td>
                  <td className="px-6 py-3.5 text-xs font-medium text-slate-900">
                    {tx.provider.displayName}
                  </td>
                  <td className="px-6 py-3.5 text-xs text-slate-800 max-w-[240px] truncate">
                    {tx.issue.title}
                  </td>
                  <td className="px-6 py-3.5 text-xs whitespace-nowrap">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                        isOperational
                          ? "border-indigo-200 bg-indigo-50 text-indigo-800"
                          : "border-emerald-200 bg-emerald-50 text-emerald-800"
                      }`}
                    >
                      {isOperational
                        ? "Operational Support"
                        : "Completion Release"}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-xs font-mono font-bold text-slate-900 text-right whitespace-nowrap">
                    {formatPaiseToINR(tx.amountPaise)}
                  </td>
                  <td className="px-6 py-3.5 text-xs whitespace-nowrap">
                    <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                      Wallet Credited
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                    {tx.releasedBy.fullName}
                  </td>
                  <td className="px-6 py-3.5 text-right whitespace-nowrap">
                    <AdminActionButton
                      variant="outline"
                      onClick={() => setSelectedTx(tx)}
                      className="text-xs px-2.5 py-1"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>View details</span>
                    </AdminActionButton>
                  </td>
                </tr>
              );
            })}
          </AdminTable>

          {totalPages > 1 && (
            <AdminPagination
              currentPage={page}
              totalPages={totalPages}
              totalItems={totalItems}
              startIndex={(page - 1) * PAGE_SIZE}
              endIndex={Math.min(page * PAGE_SIZE, totalItems)}
              onPageChange={setPage}
            />
          )}
        </div>
      )}

      <ReleaseTransactionDetailsModal
        transaction={selectedTx}
        onClose={() => setSelectedTx(null)}
      />
    </div>
  );
};
