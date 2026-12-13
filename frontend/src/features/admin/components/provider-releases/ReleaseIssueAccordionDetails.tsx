import React from "react";
import { MapPin, UserCheck, Building2, Users, IndianRupee } from "lucide-react";
import type { AdminFundReleaseItem } from "../../services/adminExecutionService";
import { formatPaiseToINR } from "../../utils/currency";

interface ReleaseIssueAccordionDetailsProps {
  item: AdminFundReleaseItem;
  showFinancialBreakdown?: boolean;
}

export const ReleaseIssueAccordionDetails: React.FC<ReleaseIssueAccordionDetailsProps> = ({
  item,
  showFinancialBreakdown = true,
}) => {
  const snapshot = item.fundingSnapshot;
  const thumbnail = item.images?.[0]?.url;
  const providerName =
    item.selectedProvider?.displayName ||
    item.selectedProvider?.organizationName ||
    item.selectedProvider?.fullName ||
    "Selected Provider";
  const providerImage =
    item.selectedProvider?.logo || item.selectedProvider?.profileImage;
  const locationText = [
    item.location?.locality,
    item.location?.city,
    item.location?.address,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Issue Details + Selected Provider */}
      <div className="lg:col-span-7 space-y-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Issue Details
          </h4>
          <div className="flex flex-col sm:flex-row gap-3.5">
            {thumbnail ? (
              <img
                src={thumbnail}
                alt={item.title}
                className="h-24 w-full sm:w-28 rounded-lg object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="h-24 w-full sm:w-28 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-[11px] text-slate-400 shrink-0">
                No Image
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-sm font-semibold text-slate-900">{item.title}</p>
              <p className="text-xs text-slate-600 line-clamp-3 whitespace-pre-wrap">
                {item.description}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 pt-1">
                {item.categoryName && (
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 border border-blue-100">
                    {item.categoryName}
                  </span>
                )}
                {locationText && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>{locationText}</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Selected Provider
          </h4>
          <div className="flex items-center gap-3">
            {providerImage ? (
              <img
                src={providerImage}
                alt={providerName}
                className="h-10 w-10 rounded-full object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="h-10 w-10 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                <UserCheck className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {providerName}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mt-0.5">
                {item.selectedProvider?.providerType && (
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="h-3 w-3 text-slate-400" />
                    <span>{item.selectedProvider.providerType}</span>
                  </span>
                )}
                {item.selectedProvider?.teamSize && (
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3 w-3 text-slate-400" />
                    <span>Team size: {item.selectedProvider.teamSize}</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Saved Funding Snapshot Breakdown */}
      {showFinancialBreakdown && snapshot && (
        <div className="lg:col-span-5">
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 h-full">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                <IndianRupee className="h-3.5 w-3.5 text-emerald-600" />
                <span>Financial Breakdown (Saved Snapshot)</span>
              </h4>
            </div>

            <dl className="divide-y divide-slate-100 text-xs">
              <div className="flex items-center justify-between py-1.5">
                <dt className="text-slate-500">Provider budget</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {formatPaiseToINR(snapshot.providerBudgetPaise)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <dt className="text-slate-500">JanFix platform fee</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {formatPaiseToINR(snapshot.platformFeePaise)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <dt className="text-slate-500">Fundraising target</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {formatPaiseToINR(snapshot.fundingTargetPaise)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <dt className="text-slate-500">Amount raised</dt>
                <dd className="font-mono font-semibold text-emerald-700">
                  {formatPaiseToINR(snapshot.amountRaisedPaise)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <dt className="text-slate-500">Operational support percentage</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {snapshot.operationalSupportPercent ?? 0}%
                </dd>
              </div>
              <div className="flex items-center justify-between py-1.5 bg-indigo-50/50 -mx-2 px-2 rounded">
                <dt className="font-medium text-indigo-900">Operational support amount</dt>
                <dd className="font-mono font-bold text-indigo-700">
                  {formatPaiseToINR(snapshot.operationalSupportPaise ?? 0)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <dt className="text-slate-500">Completion release percentage</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {snapshot.finalReleasePercent ?? 0}%
                </dd>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <dt className="text-slate-500">Completion release amount</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {formatPaiseToINR(snapshot.finalReleasePaise ?? 0)}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </div>
  );
};
