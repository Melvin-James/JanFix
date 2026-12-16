import React, { useEffect, useState } from "react";
import { getPublicIssueStats } from "../../services/issueService";
import type { PublicIssueStats } from "../../types/issue";

export interface HomepagePublicStatsProps {
  refreshTrigger?: number;
}

export const HomepagePublicStats: React.FC<HomepagePublicStatsProps> = ({
  refreshTrigger = 0,
}) => {
  const [stats, setStats] = useState<PublicIssueStats | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setError(false);

    getPublicIssueStats()
      .then((data) => {
        if (!isMounted) return;
        setStats(data);
      })
      .catch((err) => {
        if (!isMounted) return;
        console.error("Failed to load public homepage statistics", err);
        setError(true);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [refreshTrigger]);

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
      aria-label="Community civic statistics"
      className="bg-slate-900 py-10 text-white"
    >
      <div className="mx-auto max-w-7xl px-6">
        {loading ? (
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
          <p className="text-center text-sm text-slate-300">
            Live public civic statistics are currently unavailable.
          </p>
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
