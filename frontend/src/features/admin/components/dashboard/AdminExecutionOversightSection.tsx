import React from "react";
import { Link } from "react-router-dom";
import { CalendarClock, FileText } from "lucide-react";
import { AdminCard } from "..";
import { SectionHeader } from "../../../../components/UI/SectionHeader";
import { formatRelativeTime, formatScheduledDateTime } from "../../../../utils/date";
import type {
  AdminDashboardExecutionSummary,
  AdminDashboardPostponementRequest,
} from "../../types/adminDashboardTypes";

interface AdminExecutionOversightSectionProps {
  statusCounts: AdminDashboardExecutionSummary;
  postponementRequests: AdminDashboardPostponementRequest[];
}

export const AdminExecutionOversightSection: React.FC<AdminExecutionOversightSectionProps> = ({
  statusCounts,
  postponementRequests,
}) => {
  const counters: Array<{
    label: string;
    count: number;
    to: string;
    toneClass: string;
  }> = [
    {
      label: "Upcoming",
      count: statusCounts.upcomingCount,
      to: "/admin/provider-releases?tab=awaiting&executionStatus=UPCOMING",
      toneClass: "border-blue-200 bg-blue-50/50 text-blue-800 hover:border-blue-300",
    },
    {
      label: "Rescheduled",
      count: statusCounts.rescheduledCount,
      to: "/admin/provider-releases?tab=awaiting&executionStatus=RESCHEDULED",
      toneClass: "border-indigo-200 bg-indigo-50/50 text-indigo-800 hover:border-indigo-300",
    },
    {
      label: "Postponed (Awaiting Schedule)",
      count: statusCounts.postponedCount,
      to: "/admin/provider-releases?tab=awaiting&executionStatus=POSTPONED",
      toneClass: "border-amber-200 bg-amber-50/50 text-amber-800 hover:border-amber-300",
    },
    {
      label: "Ongoing",
      count: statusCounts.ongoingCount,
      to: "/admin/provider-releases?tab=awaiting&executionStatus=ONGOING",
      toneClass: "border-emerald-200 bg-emerald-50/50 text-emerald-800 hover:border-emerald-300",
    },
    {
      label: "Delayed",
      count: statusCounts.delayedCount,
      to: "/admin/provider-releases?tab=awaiting&executionStatus=DELAYED",
      toneClass:
        statusCounts.delayedCount > 0
          ? "border-red-200 bg-red-50/60 text-red-800 hover:border-red-300"
          : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300",
    },
  ];

  return (
    <section className="space-y-3" aria-label="Execution oversight and postponements">
      <SectionHeader
        icon={CalendarClock}
        iconClassName="text-indigo-600"
        title="Provider Execution Oversight & Postponements"
        subtitle="Community-funded work status counters and provider postponement requests needing admin decision."
        actionTo="/admin/provider-releases?tab=awaiting"
        actionLabel="Execution Queue"
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {counters.map((counter) => (
          <Link
            key={counter.label}
            to={counter.to}
            className={`rounded-xl border p-3.5 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${counter.toneClass}`}
          >
            <p className="text-[11px] font-medium opacity-85">{counter.label}</p>
            <p className="mt-1 text-xl font-bold">{counter.count}</p>
          </Link>
        ))}
      </div>

      <AdminCard className="p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Postponement Requests Awaiting Decision ({postponementRequests.length})
          </h3>
          <Link
            to="/admin/provider-releases?tab=awaiting&executionStatus=POSTPONEMENT_REQUESTED"
            className="text-xs font-semibold text-blue-600 hover:underline"
          >
            View All Postponements
          </Link>
        </div>

        {postponementRequests.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">
            No postponement requests awaiting admin review.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {postponementRequests.map((req) => (
              <div
                key={req.issueId}
                className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={req.linkTo}
                      className="text-sm font-semibold text-slate-900 hover:text-blue-600 hover:underline"
                    >
                      {req.title}
                    </Link>
                    {req.hasProofDocument && (
                      <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                        <FileText className="size-3 text-slate-500" aria-hidden="true" />
                        Proof attached
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 line-clamp-1">
                    <strong>{req.providerName}</strong>: “{req.reasonPreview}”
                  </p>

                  <p className="text-[11px] text-slate-400">
                    Active slot: {formatScheduledDateTime(req.referencedScheduledStartAt)} • Requested{" "}
                    {formatRelativeTime(req.requestedAt)}
                  </p>
                </div>

                <Link
                  to={req.linkTo}
                  className="inline-flex w-fit items-center rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 shrink-0"
                >
                  Review Request
                </Link>
              </div>
            ))}
          </div>
        )}
      </AdminCard>
    </section>
  );
};
