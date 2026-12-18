import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { MapPin, Clock, Eye, AlertCircle, Lock, MessageSquare, FileText, CheckCircle2 } from "lucide-react";
import type { Issue } from "../types/issue";
import { StatusBadge } from "../../../components/UI/StatusBadge";
import { formatRelativeTime } from "../../../utils/date";
import { IssueVoteButton } from "./IssueVoteButton";
import { IssueCommentsModal } from "./IssueCommentsModal";
import type { ProviderIssue } from "../../provider/types/providerTypes";

interface BaseIssueCardProps {
  className?: string;
  variant?: "user" | "provider";
  onVoteChange?: (issueId: string, hasUpvoted: boolean, newCount: number) => void;
}

interface UserIssueCardProps extends BaseIssueCardProps {
  variant?: "user";
  issue: Issue;
  onExpressInterest?: never;
  hasExpressedInterest?: never;
}

interface ProviderIssueCardProps extends BaseIssueCardProps {
  variant?: "provider";
  issue: ProviderIssue | Issue;
  onExpressInterest?: (issueId: string) => Promise<boolean>;
  hasExpressedInterest?: boolean;
}

export type IssueCardProps = UserIssueCardProps | ProviderIssueCardProps;

export const IssueCard: React.FC<IssueCardProps> = ({
  issue,
  className = "",
  variant,
  onExpressInterest,
  hasExpressedInterest = false,
  onVoteChange,
}) => {
  const navigate = useNavigate();
  const [imageError, setImageError] = useState(false);
  const [isCommentsModalOpen, setIsCommentsModalOpen] = useState(false);

  const rawImageUrl = issue.images && issue.images.length > 0 ? issue.images[0]?.url : undefined;
  const hasImage = Boolean(rawImageUrl) && !imageError;

  const locationLabel =
    issue.location?.locality ||
    issue.location?.city ||
    issue.location?.address ||
    "Location specified";

  const categoryLabel =
    "categoryName" in issue && issue.categoryName
      ? issue.categoryName
      : typeof issue.category === "object" && issue.category !== null
      ? issue.category.name
      : typeof issue.category === "string"
      ? issue.category
      : "Uncategorized";

  const isProviderCard = variant === "provider" || Boolean(onExpressInterest);

  const hasSubmittedProposal =
    ("hasSubmittedProposal" in issue && Boolean(issue.hasSubmittedProposal)) ||
    Boolean(hasExpressedInterest);

  const proposalCount =
    "proposalCount" in issue && typeof issue.proposalCount === "number"
      ? issue.proposalCount
      : undefined;

  const handleCardClick = () => {
    if (isProviderCard) {
      navigate(`/provider/issues/${issue.id}`);
    } else {
      navigate(`/issues/${issue.id}`);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleCardClick();
    }
  };

  return (
    <>
      <article
        tabIndex={0}
        role="button"
        aria-label={`View details for ${issue.title}`}
        onClick={handleCardClick}
        onKeyDown={handleKeyDown}
        className={`group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs transition-all duration-200 hover:-translate-y-1 hover:border-slate-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer ${className}`.trim()}
      >
        {/* Image container with 4:3 aspect ratio */}
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
          {hasImage ? (
            <img
              src={rawImageUrl}
              alt={issue.title}
              onError={() => setImageError(true)}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center bg-slate-100 text-slate-400">
              <AlertCircle className="h-8 w-8 text-slate-300 mb-1" />
              <span className="text-xs font-medium text-slate-400">No image available</span>
            </div>
          )}

          {/* Top Badges */}
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/90 backdrop-blur-xs px-2.5 py-1 text-xs font-semibold text-blue-700 shadow-xs border border-blue-100/60 max-w-[60%] truncate">
              {issue.visibility === "PRIVATE" && <Lock className="h-3 w-3 shrink-0 text-amber-600" />}
              <span className="truncate">{categoryLabel}</span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {"isCommunityIssue" in issue && Boolean(issue.isCommunityIssue) && (
                <span className="inline-flex items-center rounded-full bg-emerald-600 text-white px-2 py-0.5 text-[10px] font-bold shadow-xs">
                  Activity
                </span>
              )}
              <StatusBadge status={issue.status} className="shadow-xs backdrop-blur-xs" />
            </div>
          </div>
        </div>

        {/* Card Content */}
        <div className="flex flex-1 flex-col justify-between p-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 line-clamp-1 group-hover:text-blue-600 transition-colors">
              {issue.title}
            </h3>
            <p className="mt-1.5 text-xs text-slate-600 line-clamp-2 leading-relaxed">
              {issue.description}
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 space-y-2.5">
            {/* Location & Time */}
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex items-center gap-1.5 truncate">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="truncate">{locationLabel}</span>
              </div>
              <div className="flex items-center gap-1 text-xs text-slate-400 shrink-0">
                <Clock className="h-3 w-3" />
                <span>{formatRelativeTime(issue.createdAt)}</span>
              </div>
            </div>

            {/* Social Interactions & View Details */}
            {isProviderCard ? (
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  {proposalCount !== undefined && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                      <FileText className="h-3 w-3 text-slate-400" />
                      <span>{proposalCount} {proposalCount === 1 ? "proposal" : "proposals"}</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {hasSubmittedProposal ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Submitted</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/provider/issues/${issue.id}/proposal`);
                      }}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 transition-colors cursor-pointer shadow-2xs"
                    >
                      Express Interest
                    </button>
                  )}
                  
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <IssueVoteButton
                    issue={issue as Issue}
                    size="sm"
                    showLabel={false}
                    onVoteChange={
                      onVoteChange
                        ? (hasUpvoted, newCount) =>
                            onVoteChange(issue.id, hasUpvoted, newCount)
                        : undefined
                    }
                  />

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setIsCommentsModalOpen(true);
                    }}
                    title="View and post comments"
                    aria-label="View comments"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:border-slate-300 hover:text-slate-900 transition-colors cursor-pointer select-none"
                  >
                    <MessageSquare className="h-3.5 w-3.5 text-slate-500" />
                    <span>Comments</span>
                  </button>
                </div>

                <div className="flex items-center gap-1 text-xs font-medium text-blue-600 group-hover:text-blue-700">
                  <span>View</span>
                  <Eye className="h-3.5 w-3.5" />
                </div>
              </div>
            )}
          </div>
        </div>
      </article>

      {/* Comment modal */}
      {isCommentsModalOpen && (
        <IssueCommentsModal
          isOpen={isCommentsModalOpen}
          onClose={() => setIsCommentsModalOpen(false)}
          issue={issue as Issue}
        />
      )}
    </>
  );
};

export default IssueCard;
