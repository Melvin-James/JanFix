import React, { useState, useEffect } from "react";
import {
  MapPin,
  Calendar,
  Clock,
  Lock,
  Globe,
  AlertCircle,
  User,
  Sparkles,
} from "lucide-react";
import { StatusBadge } from "../../../components/UI/StatusBadge";
import type { Issue } from "../types/issue";
import { formatRelativeTime } from "../../../utils/date";
import { IssueLocationPreviewMap } from "../../admin/components/IssueLocationPreviewMap";
import { ProjectTimelineSection } from "./project/ProjectTimelineSection";
import { ProjectFundingSection } from "./project/ProjectFundingSection";
import { CommunityContributorsSection } from "./project/CommunityContributorsSection";
import { ProjectSelectedProviderCard } from "./project/ProjectSelectedProviderCard";
import { ProjectProposalDetailsSection } from "./project/ProjectProposalDetailsSection";
import { JoinActivitySection } from "./project/JoinActivitySection";
import { ProjectWorkScheduleCard } from "./project/ProjectWorkScheduleCard";

export interface IssueDetailsContentProps {
  issue: Issue;
  actions?: React.ReactNode;
  onRefreshIssue?: () => void;
  layoutMode?: "stacked" | "two-column";
  showCommunityContributors?: boolean;
  showJoinActivity?: boolean;
  showProjectBanner?: boolean;
  showReleaseBreakdown?: boolean;
  allowDonationActions?: boolean;
}

export const IssueDetailsContent: React.FC<IssueDetailsContentProps> = ({
  issue,
  actions,
  onRefreshIssue,
  layoutMode = "stacked",
  showCommunityContributors = true,
  showJoinActivity = true,
  showProjectBanner = true,
  showReleaseBreakdown = false,
  allowDonationActions = true,
}) => {
  const [donationRefreshKey, setDonationRefreshKey] = useState(0);
  const [selectedImage, setSelectedImage] = useState<string | null>(
    issue.images && issue.images.length > 0 ? issue.images[0]?.url || null : null
  );

  useEffect(() => {
    if (issue.images && issue.images.length > 0) {
      setSelectedImage(issue.images[0]?.url || null);
    } else {
      setSelectedImage(null);
    }
  }, [issue.id, issue.images]);

  const hasSelectedProposal = Boolean(issue.selectedProposalId || issue.selectedProposal);

  // Common Rejection Banner
  const rejectionNotice = issue.status === "REJECTED" && issue.rejectionReason && (
    <div className="rounded-xl border border-red-200 bg-red-50/80 p-5 shadow-xs">
      <div className="flex items-start gap-3">
        <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-red-900">Rejection Notice</h3>
          <p className="text-sm text-red-700 whitespace-pre-wrap leading-relaxed">
            {issue.rejectionReason}
          </p>
        </div>
      </div>
    </div>
  );

  // Common Project Banner
  const projectBanner = hasSelectedProposal && (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 shadow-xs flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <Sparkles className="h-5 w-5 text-indigo-600 shrink-0" />
        <div>
          <h2 className="text-sm font-semibold text-indigo-900">
            Active Civic Project Implementation
          </h2>
          <p className="text-xs text-indigo-700">
            A structured execution proposal has been approved and selected for this civic issue.
          </p>
        </div>
      </div>
      <span className="rounded-full bg-indigo-600 px-3 py-1 text-xs font-semibold text-white shadow-2xs shrink-0">
        {issue.status}
      </span>
    </div>
  );

  // Common Header Card
  const headerCard = (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 border border-blue-100">
            {issue.categoryName || "Civic Issue"}
          </span>
          <StatusBadge status={issue.status} />
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
            {issue.visibility === "PRIVATE" ? (
              <>
                <Lock className="h-3 w-3 text-amber-600" />
                <span>Private Issue</span>
              </>
            ) : (
              <>
                <Globe className="h-3 w-3 text-blue-600" />
                <span>Public Issue</span>
              </>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            <User className="h-3.5 w-3.5 text-slate-400" />
            <span>
              Reported by:{" "}
              <strong className="font-semibold text-slate-900">
                {issue.reporterName || "Community Member"}
              </strong>
            </span>
          </span>
          <span className="text-slate-300">•</span>
          <div className="inline-flex items-center gap-1 text-slate-400">
            <Clock className="h-3.5 w-3.5" />
            <span>Reported {formatRelativeTime(issue.createdAt)}</span>
          </div>
        </div>
      </div>

      <div className="mt-4">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">{issue.title}</h1>
        <p className="mt-4 text-base text-slate-700 leading-relaxed whitespace-pre-wrap">
          {issue.description}
        </p>
      </div>

      {actions && (
        <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
          {actions}
        </div>
      )}
    </div>
  );

  // Common Photos Card
  const photosCard = issue.images && issue.images.length > 0 && (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
      <h2 className="text-lg font-semibold text-slate-900">Attached Photos</h2>
      {selectedImage && (
        <div className="relative aspect-[16/9] w-full overflow-hidden rounded-lg bg-slate-100">
          <img
            src={selectedImage}
            alt="Selected issue preview"
            className="h-full w-full object-cover"
          />
        </div>
      )}
      {issue.images.length > 1 && (
        <div className="grid grid-cols-4 sm:grid-cols-6 gap-3 pt-2">
          {issue.images.map((img, idx) => (
            <button
              key={img.key || idx}
              type="button"
              onClick={() => setSelectedImage(img.url)}
              className={`relative aspect-square overflow-hidden rounded-md border-2 transition-all cursor-pointer ${
                selectedImage === img.url
                  ? "border-blue-600 ring-2 ring-blue-500/30"
                  : "border-slate-200 hover:border-slate-400"
              }`}
            >
              <img
                src={img.url}
                alt={`Thumbnail ${idx + 1}`}
                className="h-full w-full object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );

  // Common Location Card
  const locationCard = (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
      <div className="flex items-center gap-2 font-semibold text-slate-900">
        <MapPin className="h-5 w-5 text-blue-600" />
        <h2>Location Details</h2>
      </div>
      <div className="space-y-1 text-sm text-slate-600">
        <p className="font-medium text-slate-800">{issue.location.address}</p>
        {(issue.location.locality || issue.location.city) && (
          <p>
            {[
              issue.location.locality,
              issue.location.city,
              issue.location.state,
            ]
              .filter(Boolean)
              .join(", ")}
          </p>
        )}
        {issue.location.postalCode && (
          <p className="text-slate-500">PIN: {issue.location.postalCode}</p>
        )}
      </div>

      <IssueLocationPreviewMap
        coordinates={issue.location.coordinates}
        address={issue.location.address}
        className="h-44 w-full rounded-lg overflow-hidden border border-slate-200"
      />
    </div>
  );

  // Common Overview Metadata Card
  const overviewCard = (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-3">
      <div className="flex items-center gap-2 font-semibold text-slate-900">
        <Calendar className="h-5 w-5 text-emerald-600" />
        <h2>Overview & Status</h2>
      </div>
      <div className="space-y-2 text-sm text-slate-600">
        <div className="flex justify-between border-b border-slate-100 pb-2">
          <span className="text-slate-500">Current Status</span>
          <StatusBadge status={issue.status} />
        </div>
        <div className="flex justify-between border-b border-slate-100 pb-2">
          <span className="text-slate-500">Reported By</span>
          <span className="font-semibold text-slate-800">
            {issue.reporterName || "Community Member"}
          </span>
        </div>
        <div className="flex justify-between border-b border-slate-100 pb-2">
          <span className="text-slate-500">Reported Date</span>
          <span className="font-medium text-slate-800">
            {issue.createdAt
              ? new Date(issue.createdAt).toLocaleDateString()
              : "Recent"}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Visibility</span>
          <span className="font-medium text-slate-800">{issue.visibility}</span>
        </div>
      </div>
    </div>
  );

  // =========================================================================
  // TWO-COLUMN COMPOSITION (For redesigned citizen / community activity details)
  // =========================================================================
  if (layoutMode === "two-column") {
    return (
      <div className="space-y-6">
        {rejectionNotice}
        {headerCard}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Main narrative column (Roadmap, timeline, photos, location) */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-6">
            {projectBanner}

            {photosCard}

            {hasSelectedProposal && (
              <>
                <ProjectWorkScheduleCard issue={issue} />

                {/* 1. Execution Roadmap & Proposal Breakdown */}
                {issue.selectedProposal && (
                  <ProjectProposalDetailsSection proposal={issue.selectedProposal} />
                )}

                {/* 2. Project Lifecycle Timeline */}
                {issue.timelineEvents && issue.timelineEvents.length > 0 && (
                  <ProjectTimelineSection events={issue.timelineEvents} />
                )}

                {/* 3. Community Contributors List (for Community Funded projects) */}
                {issue.fundingSnapshot?.fundingType === "COMMUNITY_FUNDING" && (
                  <CommunityContributorsSection
                    issueId={issue.id}
                    refreshTrigger={donationRefreshKey}
                  />
                )}
              </>
            )}

            {/* Location Details with Map Preview */}
            {locationCard}
          </div>

          {/* Supporting sidebar column (Community activity participation, provider, funding, metadata) */}
          <div className="lg:col-span-5 xl:col-span-4 space-y-6 lg:sticky lg:top-6">
            {/* Community Activity Participation Card */}
            {issue.isCommunityIssue && (
              <JoinActivitySection
                issue={issue}
                onRefresh={onRefreshIssue}
                compact={true}
              />
            )}

            {/* Selected Service Provider Profile */}
            {hasSelectedProposal && issue.selectedProvider && (
              <ProjectSelectedProviderCard provider={issue.selectedProvider} />
            )}

            {/* Funding Information & Platform Fee Transparency */}
            {hasSelectedProposal && issue.fundingSnapshot && (
              <ProjectFundingSection
                snapshot={issue.fundingSnapshot}
                issueId={issue.id}
                issueTitle={issue.title}
                issueStatus={issue.status}
                allowDonationActions={allowDonationActions}
                onDonationSuccess={() => {
                  setDonationRefreshKey((prev) => prev + 1);
                  onRefreshIssue?.();
                }}
              />
            )}

            {/* Overview Metadata Card */}
            {overviewCard}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // CLASSIC STACKED LAYOUT (Preserved for Admin and Provider Issue Details)
  // =========================================================================
  return (
    <div className="space-y-6">
      {rejectionNotice}
      {showProjectBanner && projectBanner}
      {headerCard}

      {hasSelectedProposal && (
        <div className="space-y-6 pt-2">
          <ProjectWorkScheduleCard issue={issue} />

          {issue.timelineEvents && issue.timelineEvents.length > 0 && (
            <ProjectTimelineSection events={issue.timelineEvents} />
          )}

          {issue.fundingSnapshot && (
            <ProjectFundingSection
              snapshot={issue.fundingSnapshot}
              issueId={issue.id}
              issueTitle={issue.title}
              issueStatus={issue.status}
              showReleaseBreakdown={showReleaseBreakdown}
              allowDonationActions={allowDonationActions}
              onDonationSuccess={() => {
                setDonationRefreshKey((prev) => prev + 1);
                onRefreshIssue?.();
              }}
            />
          )}

          {showCommunityContributors &&
            issue.fundingSnapshot?.fundingType === "COMMUNITY_FUNDING" && (
              <CommunityContributorsSection
                issueId={issue.id}
                refreshTrigger={donationRefreshKey}
              />
            )}

          {issue.selectedProvider && (
            <ProjectSelectedProviderCard provider={issue.selectedProvider} />
          )}

          {issue.selectedProposal && (
            <ProjectProposalDetailsSection proposal={issue.selectedProposal} />
          )}

          {showJoinActivity && issue.isCommunityIssue && (
            <JoinActivitySection issue={issue} onRefresh={onRefreshIssue} />
          )}
        </div>
      )}

      {photosCard}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {locationCard}
        {overviewCard}
      </div>
    </div>
  );
};

export default IssueDetailsContent;
