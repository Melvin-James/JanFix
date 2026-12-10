import React, { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { Briefcase, MapPin, Calendar, Loader2, ArrowRight } from "lucide-react";
import toast from "react-hot-toast";
import ProviderLayout from "../components/workspace/ProviderLayout";
import {
  providerExecutionService,
  type AssignedWorkIssueItem,
} from "../services/providerExecutionService";

export const ProviderAssignedWorkPage: React.FC = () => {
  const [issues, setIssues] = useState<AssignedWorkIssueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const fetchAssigned = useCallback(async (targetPage: number) => {
    try {
      setLoading(true);
      const data = await providerExecutionService.getAssignedWork(targetPage, 10);
      setIssues(data.issues);
      setTotalPages(Math.max(1, data.totalPages));
    } catch {
      toast.error("Failed to load assigned work.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAssigned(page);
  }, [fetchAssigned, page]);

  const formatINR = (paise = 0) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(paise / 100);

  return (
    <ProviderLayout>
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Briefcase className="h-5 w-5 text-emerald-600" />
            <span>Assigned Work</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Community-funded projects where operational support has been released to your JanFix wallet.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
        </div>
      ) : issues.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          No active assigned work yet. Once operational support is released for a selected project, it will appear here.
        </div>
      ) : (
        <div className="grid gap-4">
          {issues.map((issue) => (
            <div
              key={issue.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                    {issue.status}
                  </span>
                  {issue.categoryName && (
                    <span className="text-xs text-slate-500">{issue.categoryName}</span>
                  )}
                </div>
                <h2 className="text-base font-semibold text-slate-900">{issue.title}</h2>
                {issue.location?.city && (
                  <p className="text-xs text-slate-500 flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    <span>{issue.location.address || issue.location.city}</span>
                  </p>
                )}
                <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-600">
                  <span>
                    Budget:{" "}
                    <strong className="text-slate-900">
                      {formatINR(issue.fundingSnapshot?.providerBudgetPaise)}
                    </strong>
                  </span>
                  <span>
                    Operational Released:{" "}
                    <strong className="text-emerald-700">
                      {formatINR(issue.fundingSnapshot?.operationalSupportPaise)}
                    </strong>
                  </span>
                  {issue.executionDetails?.expectedStartDate && (
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      Start:{" "}
                      <strong>
                        {new Date(issue.executionDetails.expectedStartDate).toLocaleDateString("en-IN")}
                      </strong>
                    </span>
                  )}
                </div>
              </div>

              <Link
                to={`/provider/issues/${issue.id}`}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors shrink-0"
              >
                <span>Manage Execution</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
        </div>
      )}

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
    </div>
    </ProviderLayout>
  );
};
