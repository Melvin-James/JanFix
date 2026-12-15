import React from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Image as ImageIcon, Shield } from "lucide-react";
import { AdminCard } from "..";
import { StatusBadge } from "../../../../components/UI/StatusBadge";
import { SectionHeader } from "../../../../components/UI/SectionHeader";
import { formatPaiseToINR } from "../../utils/currency";
import { formatRelativeTime, formatScheduledDateTime } from "../../../../utils/date";
import type {
  AdminDashboardCompletionReview,
  AdminDashboardExceptionItem,
  AdminDashboardNgoExecutionItem,
} from "../../types/adminDashboardTypes";

function formatWaitDuration(ms: number): string {
  const mins = Math.max(0, Math.floor(ms / 60000));
  const days = Math.floor(mins / (24 * 60));
  const hours = Math.floor((mins % (24 * 60)) / 60);
  if (days > 0) return `${days}d ${hours}h waiting`;
  if (hours > 0) return `${hours}h ${mins % 60}m waiting`;
  return `${mins}m waiting`;
}

interface AdminCompletionAndExceptionsSectionProps {
  completionReviews: AdminDashboardCompletionReview[];
  ngoOwnFundedExecution: {
    totalPlannedCount: number;
    items: AdminDashboardNgoExecutionItem[];
    lifecycleNote: string;
  };
  exceptions: AdminDashboardExceptionItem[];
}

export const AdminCompletionAndExceptionsSection: React.FC<
  AdminCompletionAndExceptionsSectionProps
> = ({ completionReviews, ngoOwnFundedExecution, exceptions }) => {
  return (
    <div className="space-y-6">
      {/* Awaiting Completion Review */}
      <section className="space-y-3" aria-label="Awaiting completion review">
        <SectionHeader
          icon={CheckCircle2}
          iconClassName="text-emerald-600"
          title="Awaiting Completion Review"
          subtitle="Completion evidence submitted by service providers (including NGO own-funded projects)."
          count={completionReviews.length}
          actionTo="/admin/provider-releases?tab=awaiting&completionStatus=PENDING"
          actionLabel="View Completion Queue"
        />

        <AdminCard className="p-4">
          {completionReviews.length === 0 ? (
            <p className="py-5 text-center text-xs text-slate-500">
              No completion evidence submissions are pending admin review.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {completionReviews.map((item) => (
                <div
                  key={item.issueId}
                  className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {item.firstProofThumbnailUrl ? (
                      <img
                        src={item.firstProofThumbnailUrl}
                        alt={`Completion proof preview for ${item.title}`}
                        className="size-12 shrink-0 rounded-lg border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex size-12 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-400">
                        <ImageIcon className="size-5" aria-hidden="true" />
                      </div>
                    )}

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={item.linkTo}
                          className="text-sm font-semibold text-slate-900 hover:text-blue-600 hover:underline truncate"
                        >
                          {item.title}
                        </Link>
                        {item.fundingType === "NGO_OWN_FUNDING" && (
                          <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-800">
                            NGO Own-Funded
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-600">
                        Provider: <strong>{item.selectedProviderName}</strong> •{" "}
                        {item.proofCount}{" "}
                        {item.proofCount === 1 ? "evidence file" : "evidence files"}
                      </p>

                      <p className="text-[11px] text-slate-400">
                        Submitted {formatScheduledDateTime(item.completionSubmittedAt)} (
                        {formatWaitDuration(item.waitingDurationMs)})
                      </p>
                    </div>
                  </div>

                  <Link
                    to={item.linkTo}
                    className="inline-flex w-fit items-center rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 shrink-0"
                  >
                    Review Completion
                  </Link>
                </div>
              ))}
            </div>
          )}
        </AdminCard>
      </section>

      {/* Distinct NGO Own-Funded Execution Tracking */}
      {ngoOwnFundedExecution.totalPlannedCount > 0 && (
        <section className="space-y-3" aria-label="NGO own-funded execution">
          <SectionHeader
            icon={Shield}
            iconClassName="text-indigo-600"
            title="NGO Own-Funded Projects (PLANNED)"
            subtitle={ngoOwnFundedExecution.lifecycleNote}
            count={ngoOwnFundedExecution.totalPlannedCount}
          />

          <AdminCard className="p-4">
            <div className="divide-y divide-slate-100">
              {ngoOwnFundedExecution.items.map((ngo) => (
                <div
                  key={ngo.issueId}
                  className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={ngo.linkTo}
                        className="text-sm font-semibold text-slate-900 hover:text-blue-600 hover:underline"
                      >
                        {ngo.title}
                      </Link>
                      {ngo.completionStatus && (
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                          Completion: {ngo.completionStatus}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">
                      NGO: <strong>{ngo.providerName}</strong> • {ngo.scheduleNote}
                    </p>
                    {ngo.permissionApprovedAt && (
                      <p className="text-[11px] text-slate-400">
                        Permission approved {formatRelativeTime(ngo.permissionApprovedAt)}
                      </p>
                    )}
                  </div>

                  <Link
                    to={ngo.linkTo}
                    className="inline-flex w-fit items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
                  >
                    Inspect Project
                  </Link>
                </div>
              ))}
            </div>
          </AdminCard>
        </section>
      )}

      {/* Delayed & Exceptional Projects */}
      <section className="space-y-3" aria-label="Delayed and exceptional projects">
        <SectionHeader
          icon={AlertTriangle}
          iconClassName="text-amber-600"
          title="Delayed & Exceptional Projects"
          subtitle="Actionable execution delays, missing schedules, or financial reconciliation anomalies."
          count={exceptions.length}
        />

        <AdminCard className="p-4">
          {exceptions.length === 0 ? (
            <p className="py-5 text-center text-xs text-emerald-700">
              No delayed work or lifecycle/financial anomalies detected.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {exceptions.map((ex) => (
                <div
                  key={ex.id}
                  className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {ex.title}
                      </span>
                      {ex.executionStatus && <StatusBadge status={ex.executionStatus} />}
                      {typeof ex.discrepancyPaise === "number" && (
                        <span className="rounded bg-amber-50 px-2 py-0.5 text-[11px] font-mono font-semibold text-amber-800 border border-amber-200">
                          Diff: {formatPaiseToINR(ex.discrepancyPaise, { alwaysShowDecimals: true })}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">{ex.subtitle}</p>
                  </div>

                  <Link
                    to={ex.linkTo}
                    className="inline-flex w-fit items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
                  >
                    Investigate
                  </Link>
                </div>
              ))}
            </div>
          )}
        </AdminCard>
      </section>
    </div>
  );
};
