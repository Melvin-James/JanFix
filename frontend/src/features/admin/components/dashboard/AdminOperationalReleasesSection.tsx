import React from "react";
import { Link } from "react-router-dom";
import { HandCoins } from "lucide-react";
import { AdminCard, AdminTable } from "..";
import { SectionHeader } from "../../../../components/UI/SectionHeader";
import { formatPaiseToINR } from "../../utils/currency";
import { formatDateOnly, formatScheduledDateTime } from "../../../../utils/date";
import type { AdminDashboardReadyRelease } from "../../types/adminDashboardTypes";

interface AdminOperationalReleasesSectionProps {
  items: AdminDashboardReadyRelease[];
  totalCount: number;
}

export const AdminOperationalReleasesSection: React.FC<AdminOperationalReleasesSectionProps> = ({
  items,
  totalCount,
}) => {
  return (
    <section className="space-y-3" aria-label="Awaiting operational support release">
      <SectionHeader
        icon={HandCoins}
        iconClassName="text-emerald-600"
        title="Awaiting Operational Support Release"
        subtitle="Community-funded GOAL_REACHED projects with expected start dates submitted."
        count={totalCount}
        actionTo="/admin/provider-releases?tab=ready"
        actionLabel="Open Provider Releases"
      />

      <AdminCard>
        {items.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No community-funded projects are currently awaiting operational support release.
          </div>
        ) : (
          <AdminTable
            columns={[
              "Project & Provider",
              "Saved Budget Snapshot",
              "Operational Release",
              "Goal Reached / Expected Start",
              { header: "Action", align: "right" },
            ]}
            minWidth="min-w-[800px]"
          >
            {items.map((item) => (
              <tr key={item.issueId} className="hover:bg-slate-50/80">
                <td className="px-6 py-3.5">
                  <Link
                    to={item.linkTo}
                    className="text-sm font-semibold text-slate-900 hover:text-blue-600 hover:underline"
                  >
                    {item.title}
                  </Link>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Provider:{" "}
                    <span className="font-medium text-slate-700">
                      {item.selectedProviderName}
                    </span>
                  </p>
                </td>

                <td className="px-6 py-3.5 font-mono text-xs font-semibold text-slate-800">
                  {formatPaiseToINR(item.providerBudgetPaise, {
                    alwaysShowDecimals: true,
                  })}
                </td>

                <td className="px-6 py-3.5 font-mono text-xs font-bold text-emerald-700">
                  {formatPaiseToINR(item.operationalSupportPaise, {
                    alwaysShowDecimals: true,
                  })}
                </td>

                <td className="px-6 py-3.5 text-xs text-slate-600">
                  <p>
                    Start:{" "}
                    <strong>
                      {item.expectedStartDate
                        ? formatDateOnly(item.expectedStartDate)
                        : "—"}
                    </strong>
                  </p>
                  {item.goalReachedAt && (
                    <p className="text-[11px] text-slate-400">
                      Goal reached {formatScheduledDateTime(item.goalReachedAt)}
                    </p>
                  )}
                </td>

                <td className="px-6 py-3.5 text-right">
                  <Link
                    to={item.linkTo}
                    className="inline-flex items-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    View &amp; Release
                  </Link>
                </td>
              </tr>
            ))}
          </AdminTable>
        )}
      </AdminCard>
    </section>
  );
};
