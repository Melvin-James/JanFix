import React from "react";
import { Link } from "react-router-dom";
import { AlertCircle, Clock, Eye, Globe, Lock, MapPin } from "lucide-react";
import { AdminCard, AdminTable } from "..";
import { SectionHeader } from "../../../../components/UI/SectionHeader";
import { formatRelativeTime, formatScheduledDateTime } from "../../../../utils/date";
import type { AdminDashboardReportedIssue } from "../../types/adminDashboardTypes";

function formatDurationMs(ms: number): string {
  const safeMs = Math.max(0, ms);
  const totalMinutes = Math.floor(safeMs / 60000);
  if (totalMinutes < 1) return "< 1m";
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const mins = totalMinutes % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  parts.push(`${mins}m`);
  return parts.join(" ");
}

interface AdminReportedIssuesSectionProps {
  items: AdminDashboardReportedIssue[];
  eligibleCount: number;
  inWindowCount: number;
}

export const AdminReportedIssuesSection: React.FC<AdminReportedIssuesSectionProps> = ({
  items,
  eligibleCount,
  inWindowCount,
}) => {
  return (
    <section className="space-y-3" aria-label="Recent reported issues">
      <SectionHeader
        icon={AlertCircle}
        iconClassName="text-blue-600"
        title="Recent Reported Issues"
        subtitle={`${eligibleCount} review-eligible • ${inWindowCount} in interaction window`}
        count={eligibleCount + inWindowCount}
        rightContent={
          inWindowCount > 0 ? (
            <Link
              to="/admin/issues?status=IN_WINDOW"
              className="text-xs font-medium text-amber-700 hover:underline"
            >
              View In-Window ({inWindowCount})
            </Link>
          ) : null
        }
        actionTo="/admin/issues?status=REPORTED"
        actionLabel="View All Reported"
      />

      <AdminCard>
        {items.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No pending reported issues require review right now.
          </div>
        ) : (
          <AdminTable
            columns={[
              "Issue & Reporter",
              "Category & Location",
              "Submitted",
              "Review Eligibility",
              { header: "Action", align: "right" },
            ]}
            minWidth="min-w-[820px]"
          >
            {items.map((item) => {
              const locText =
                item.location?.locality ||
                item.location?.city ||
                item.location?.address ||
                "Location attached";

              return (
                <tr key={item.id} className="hover:bg-slate-50/80">
                  <td className="px-6 py-3.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Link
                          to={item.linkTo}
                          className="text-sm font-semibold text-slate-900 hover:text-blue-600 hover:underline truncate max-w-xs"
                        >
                          {item.title}
                        </Link>
                        {item.visibility === "PRIVATE" ? (
                          <span
                            title="Private Issue"
                            className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 border border-amber-200"
                          >
                            <Lock className="size-2.5" aria-hidden="true" />
                            Private
                          </span>
                        ) : (
                          <span
                            title="Public Issue"
                            className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                          >
                            <Globe className="size-2.5" aria-hidden="true" />
                            Public
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {item.reporterName}
                        {item.reporterEmail ? ` (${item.reporterEmail})` : ""}
                      </p>
                    </div>
                  </td>

                  <td className="px-6 py-3.5">
                    <span className="inline-flex items-center rounded bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                      {item.categoryName}
                    </span>
                    <div className="mt-1 flex items-center gap-1 text-xs text-slate-500 max-w-[200px] truncate">
                      <MapPin className="size-3 text-slate-400 shrink-0" aria-hidden="true" />
                      <span className="truncate">{locText}</span>
                    </div>
                  </td>

                  <td className="px-6 py-3.5 text-xs text-slate-600">
                    <p className="font-medium text-slate-800">
                      {formatScheduledDateTime(item.createdAt)}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {formatRelativeTime(item.createdAt)} ({formatDurationMs(item.elapsedMs)} elapsed)
                    </p>
                  </td>

                  <td className="px-6 py-3.5">
                    {item.isReviewEligible ? (
                      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                        Review Eligible
                      </span>
                    ) : (
                      <div className="space-y-0.5">
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                          <Clock className="size-3" aria-hidden="true" />
                          In Interaction Window
                        </span>
                        <p className="text-[11px] text-slate-500">
                          {formatDurationMs(item.remainingInteractionMs)} remaining
                        </p>
                      </div>
                    )}
                  </td>

                  <td className="px-6 py-3.5 text-right">
                    <Link
                      to={item.linkTo}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        item.isReviewEligible
                          ? "bg-blue-600 text-white hover:bg-blue-700"
                          : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <Eye className="size-3.5" aria-hidden="true" />
                      <span>{item.isReviewEligible ? "Review Issue" : "View Details"}</span>
                    </Link>
                  </td>
                </tr>
              );
            })}
          </AdminTable>
        )}
      </AdminCard>
    </section>
  );
};
