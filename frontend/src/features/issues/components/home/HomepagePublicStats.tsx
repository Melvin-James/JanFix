import React, { useCallback } from "react";
import { RefreshCw } from "lucide-react";
import { getPublicIssueStats } from "../../services/issueService";
import type { PublicIssueStats } from "../../types/issue";
import { useIntersectionObserver } from "../../../../hooks/useIntersectionObserver";
import { useDeferredFetch } from "../../../../hooks/useDeferredFetch";

export interface HomepagePublicStatsProps {
  refreshTrigger?: number;
}

export const HomepagePublicStats: React.FC<HomepagePublicStatsProps> = ({
  refreshTrigger = 0,
}) => {
  const { ref: sectionRef, hasIntersected } =
    useIntersectionObserver<HTMLElement>();

  const fetchStats = useCallback(
    (signal: AbortSignal) => getPublicIssueStats(signal),
    []
  );

  const {
    data: stats,
    loading,
    error,
    retry,
  } = useDeferredFetch<PublicIssueStats | null>({
    enabled: hasIntersected,
    fetcher: fetchStats,
    initialData: null,
    refreshTrigger,
    errorMessage: "Live public civic statistics are currently unavailable.",
  });

  const items = stats
    ? [
        {
          value: stats.publicIssuesReported.toLocaleString("en-IN"),
          label: "Public Issues Reported",
          accent: false,
        },
        {
          value: stats.inProgressCount.toLocaleString("en-IN"),
          label: "Currently In Progress",
          accent: true,
        },
        {
          value: stats.resolvedCount.toLocaleString("en-IN"),
          label: "Issues Resolved",
          accent: false,
        },
        {
          value: stats.communityActivitiesCount.toLocaleString("en-IN"),
          label: "Community Activities",
          accent: true,
        },
      ]
    : [];

  return (
    <section
      ref={sectionRef}
      aria-label="Community civic statistics"
      className="bg-slate-900 py-10 text-white"
    >
      <div className="mx-auto max-w-7xl px-6">
        {!hasIntersected || loading ? (
          <div
            aria-label="Loading community statistics"
            className="grid grid-cols-2 gap-6 text-center md:grid-cols-4"
          >
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="space-y-2 py-1">
                <div className="mx-auto h-8 w-20 animate-pulse rounded-md bg-slate-700" />
                <div className="mx-auto h-3 w-32 animate-pulse rounded bg-slate-800" />
              </div>
            ))}
          </div>
        ) : error || !stats ? (
          <div className="flex flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-slate-300">
              Live public civic statistics are currently unavailable.
            </p>
            <button
              type="button"
              onClick={retry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-6 text-center md:grid-cols-4">
            {items.map((item) => (
              <div key={item.label}>
                <div
                  className={`text-3xl font-bold ${
                    item.accent ? "text-emerald-400" : "text-white"
                  }`}
                >
                  {item.value}
                </div>
                <div className="mt-1 text-xs uppercase tracking-wider text-slate-300">
                  {item.label}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

export default HomepagePublicStats;
