import React from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Clock, Compass, Globe, Lock, MapPin } from "lucide-react";
import { SectionHeader } from "../../../../components/UI/SectionHeader";
import { formatScheduledDateTime, formatTimeRemaining } from "../../../../utils/date";
import type { ProviderDashboardOpportunity } from "../../types/providerDashboardTypes";

interface ProviderOpportunitiesSectionProps {
  opportunities: ProviderDashboardOpportunity[];
  serverNowMs: number;
}

export const ProviderOpportunitiesSection: React.FC<ProviderOpportunitiesSectionProps> = ({
  opportunities,
  serverNowMs,
}) => {
  return (
    <section className="space-y-3" aria-label="Relevant issue opportunities">
      <SectionHeader
        icon={Compass}
        iconClassName="text-blue-600"
        title="Relevant Verified Opportunities"
        subtitle="Open verified issues matching your approved service categories."
        count={opportunities.length}
        actionTo="/provider/issues"
        actionLabel="View All Opportunities"
      />

      {opportunities.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
          No open verified issue opportunities match your service categories right now.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {opportunities.map((opp) => {
            const locationText =
              opp.location?.city || opp.location?.address || "Location attached";
            const deadlineInfo = opp.proposalDeadlineAt
              ? formatTimeRemaining(opp.proposalDeadlineAt, serverNowMs)
              : null;

            return (
              <article
                key={opp.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-2xs hover:border-blue-200 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {opp.categoryName && (
                        <span className="inline-flex items-center rounded bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                          {opp.categoryName}
                        </span>
                      )}
                      {opp.visibility === "PRIVATE" ? (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          <Lock className="size-3" aria-hidden="true" />
                          Verified Private
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                          <Globe className="size-3" aria-hidden="true" />
                          Public
                        </span>
                      )}
                    </div>

                    {opp.hasSubmittedProposal && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="size-3" aria-hidden="true" />
                        Proposal Submitted
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 line-clamp-1">
                      {opp.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 line-clamp-2">
                      {opp.description}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3.5 text-slate-400" aria-hidden="true" />
                      {locationText}
                    </span>
                    {opp.proposalDeadlineAt && (
                      <span
                        className="inline-flex items-center gap-1 text-slate-600"
                        title={formatScheduledDateTime(opp.proposalDeadlineAt)}
                      >
                        <Clock className="size-3.5 text-slate-400" aria-hidden="true" />
                        Closes {formatScheduledDateTime(opp.proposalDeadlineAt)}
                        {deadlineInfo && !deadlineInfo.isPast
                          ? ` (${deadlineInfo.label.replace(/^Starts in /, "")} left)`
                          : ""}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="text-[11px] text-slate-500">
                    {opp.proposalCount}{" "}
                    {opp.proposalCount === 1 ? "proposal" : "proposals"} submitted
                  </span>
                  <Link
                    to={`/provider/issues/${opp.id}`}
                    className={`inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      opp.hasSubmittedProposal
                        ? "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        : "bg-blue-600 text-white hover:bg-blue-700"
                    }`}
                  >
                    {opp.hasSubmittedProposal ? "View Proposal" : "Submit Proposal"}
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
